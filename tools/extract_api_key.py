#!/usr/bin/env python3
"""Trích x-api-key (Constant.X_API_KEY) từ file APK/XAPK DigiShop.

Cách dùng:
    python3 tools/extract_api_key.py <file.apk|file.xapk>

Chỉ dùng thư viện chuẩn của Python 3. Giá trị in ra dùng để điền biến
môi trường DIGISHOP_API_KEY khi deploy Render hoặc chạy local.
"""
import struct
import sys
import zipfile


def uleb(data, off):
    r = 0
    sh = 0
    while True:
        b = data[off]
        off += 1
        r |= (b & 0x7F) << sh
        if not (b & 0x80):
            return r, off
        sh += 7


class Dex:
    def __init__(self, data):
        self.d = data
        self.s_off = struct.unpack_from("<I", data, 0x3C)[0]
        self.t_off = struct.unpack_from("<I", data, 0x44)[0]
        self.f_off = struct.unpack_from("<I", data, 0x54)[0]
        self.c_size, self.c_off = struct.unpack_from("<II", data, 0x60)
        self._strs = {}

    def string(self, idx):
        if idx in self._strs:
            return self._strs[idx]
        (off,) = struct.unpack_from("<I", self.d, self.s_off + idx * 4)
        _, p = uleb(self.d, off)
        end = self.d.index(b"\x00", p)
        s = self.d[p:end].decode("utf-8", "replace")
        self._strs[idx] = s
        return s

    def type_desc(self, idx):
        (sidx,) = struct.unpack_from("<I", self.d, self.t_off + idx * 4)
        return self.string(sidx)

    def field_name(self, idx):
        _, _, name_idx = struct.unpack_from("<HHI", self.d,
                                            self.f_off + idx * 8)
        return self.string(name_idx)

    def encoded_value(self, off):
        hdr = self.d[off]
        off += 1
        typ = hdr & 0x1F
        arg = hdr >> 5
        if typ == 0x17:  # string
            n = arg + 1
            idx = int.from_bytes(self.d[off:off + n], "little")
            return self.string(idx), off + n
        if typ == 0x1C:  # array
            size, off = uleb(self.d, off)
            vals = []
            for _ in range(size):
                v, off = self.encoded_value(off)
                vals.append(v)
            return vals, off
        if typ in (0x1E, 0x1F):
            return None, off
        return None, off + arg + 1

    def static_field_values(self, class_desc, field_name):
        for ci in range(self.c_size):
            base = self.c_off + ci * 32
            (class_idx,) = struct.unpack_from("<I", self.d, base)
            if self.type_desc(class_idx) != class_desc:
                continue
            (data_off,) = struct.unpack_from("<I", self.d, base + 24)
            (values_off,) = struct.unpack_from("<I", self.d, base + 28)
            if not data_off or not values_off:
                return None
            p = data_off
            sf_size, p = uleb(self.d, p)
            _, p = uleb(self.d, p)  # instance fields
            _, p = uleb(self.d, p)  # direct methods
            _, p = uleb(self.d, p)  # virtual methods
            field_idxs = []
            cur = 0
            for _ in range(sf_size):
                diff, p = uleb(self.d, p)
                cur += diff
                field_idxs.append(cur)
                _, p = uleb(self.d, p)  # access flags
            size, p = uleb(self.d, values_off)
            values = []
            for _ in range(size):
                v, p = self.encoded_value(p)
                values.append(v)
            for i, fidx in enumerate(field_idxs):
                if self.field_name(fidx) == field_name and i < len(values):
                    return values[i]
        return None


def dex_files_from(path):
    z = zipfile.ZipFile(path)
    names = z.namelist()
    dexes = [n for n in names if n.startswith("classes") and
             n.endswith(".dex")]
    if dexes:
        return [(n, z.read(n)) for n in sorted(dexes)]
    apks = [n for n in names if n.endswith(".apk")]
    apks.sort(key=lambda n: z.getinfo(n).file_size, reverse=True)
    for apk in apks:
        inner = zipfile.ZipFile(__import__("io").BytesIO(z.read(apk)))
        dexes = [n for n in inner.namelist()
                 if n.startswith("classes") and n.endswith(".dex")]
        if dexes:
            return [(n, inner.read(n)) for n in sorted(dexes)]
    return []


def main():
    if len(sys.argv) < 2:
        print("Cách dùng: python3 tools/extract_api_key.py <file.apk|file.xapk>")
        return 2
    for name, data in dex_files_from(sys.argv[1]):
        dx = Dex(data)
        v = dx.static_field_values(
            "Lcom/vnptmedia/soft/vn/model/utilities/Constant;",
            "X_API_KEY")
        if v:
            print(v)
            return 0
    print("Không tìm thấy X_API_KEY trong file đã cho.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
