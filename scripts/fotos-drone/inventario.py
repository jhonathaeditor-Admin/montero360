#!/usr/bin/env python3
"""Inventário do ensaio de drone (só leitura dos originais).

Para cada DNG: nome, tamanho, dimensões, horário, câmera, lente/distância focal, exposição, GPS, altitude absoluta e
relativa, ângulos do gimbal e do drone (XMP da DJI). Os originais são abertos só para leitura; nada é escrito na pasta
das fotos. Saída: inventario.json e inventario.csv na pasta de trabalho (privada: tem GPS).

  python3 inventario.py <pasta-das-fotos> <pasta-de-saida>
"""
import csv, json, os, re, struct, sys

ORIG, SAIDA = sys.argv[1], sys.argv[2]
os.makedirs(SAIDA, exist_ok=True)

XMP_CAMPOS = ['AbsoluteAltitude', 'RelativeAltitude', 'GimbalRollDegree', 'GimbalYawDegree', 'GimbalPitchDegree',
              'FlightRollDegree', 'FlightYawDegree', 'FlightPitchDegree', 'GpsLatitude', 'GpsLongitude', 'GpsLongtitude',
              'CalibratedFocalLength', 'CalibratedOpticalCenterX', 'CalibratedOpticalCenterY', 'DewarpData', 'DewarpFlag',
              'RtkFlag', 'LRFTargetDistance', 'ImageSource', 'DroneModel', 'CamReverse', 'GimbalReverse']

def ler_xmp(dados):
    m = re.search(rb'<x:xmpmeta.*?</x:xmpmeta>', dados, re.S)
    if not m:
        return {}
    x = m.group(0).decode('utf-8', 'replace')
    out = {}
    for c in XMP_CAMPOS:
        mm = re.search(r'drone-dji:%s="([^"]*)"' % c, x) or re.search(r'<drone-dji:%s>([^<]*)</drone-dji:%s>' % (c, c), x)
        if mm:
            out[c] = mm.group(1)
    for c in ['CreateDate', 'ModifyDate']:
        mm = re.search(r'xmp:%s="([^"]*)"' % c, x)
        if mm:
            out[c] = mm.group(1)
    return out

# TIFF/EXIF mínimo (DNG é TIFF): lê as tags que interessam do IFD0 e do EXIF IFD
TAGS = {0x010F: 'Make', 0x0110: 'Model', 0x0132: 'DateTime', 0x8769: 'ExifIFD', 0x8825: 'GPSIFD', 0xC614: 'UniqueCameraModel',
        0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8827: 'ISO', 0x9003: 'DateTimeOriginal', 0x920A: 'FocalLength',
        0xA405: 'FocalLength35mm', 0xA434: 'LensModel', 0x9011: 'OffsetTimeOriginal', 0x0112: 'Orientation'}
TIPOS = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 11: 4, 12: 8}

def ler_tiff(dados):
    e = '<' if dados[:2] == b'II' else '>'
    def u16(o): return struct.unpack(e + 'H', dados[o:o + 2])[0]
    def u32(o): return struct.unpack(e + 'I', dados[o:o + 4])[0]
    def valor(t, n, o):
        tam = TIPOS.get(t, 1) * n
        p = o if tam <= 4 else u32(o)
        if t == 2: return dados[p:p + n].split(b'\0')[0].decode('latin1').strip()
        if t == 3: return [u16(p + 2 * i) for i in range(n)] if n > 1 else u16(p)
        if t == 4: return [u32(p + 4 * i) for i in range(n)] if n > 1 else u32(p)
        if t in (5, 10):
            fmt = e + ('II' if t == 5 else 'ii')
            vals = [struct.unpack(fmt, dados[p + 8 * i:p + 8 * i + 8]) for i in range(n)]
            vals = [a / b if b else 0 for a, b in vals]
            return vals if n > 1 else vals[0]
        return None
    out = {}
    def ifd(o, gps=False):
        if o <= 0 or o + 2 > len(dados): return
        for i in range(u16(o)):
            p = o + 2 + 12 * i
            tag, t, n = u16(p), u16(p + 2), u32(p + 4)
            if gps:
                if tag in (1, 2, 3, 4, 5, 6):
                    out['GPS%d' % tag] = valor(t, n, p + 8)
                continue
            nome = TAGS.get(tag)
            if not nome: continue
            v = valor(t, n, p + 8)
            if nome == 'ExifIFD': ifd(v)
            elif nome == 'GPSIFD': ifd(v, gps=True)
            else: out[nome] = v
    ifd(u32(4))
    return out

linhas = []
for nome in sorted(os.listdir(ORIG)):
    if not nome.lower().endswith('.dng'):
        continue
    caminho = os.path.join(ORIG, nome)
    with open(caminho, 'rb') as f:  # só leitura
        cab = f.read(4 << 20)       # metadados ficam no começo do arquivo
    t = ler_tiff(cab)
    x = ler_xmp(cab)
    r = {'arquivo': nome, 'bytes': os.path.getsize(caminho), **{k: t.get(k) for k in ['Make', 'Model', 'UniqueCameraModel', 'DateTimeOriginal', 'OffsetTimeOriginal',
         'ExposureTime', 'FNumber', 'ISO', 'FocalLength', 'FocalLength35mm', 'LensModel', 'Orientation']}, **x}
    linhas.append(r)

with open(os.path.join(SAIDA, 'inventario.json'), 'w') as f:
    json.dump(linhas, f, ensure_ascii=False, indent=1)
campos = sorted({k for r in linhas for k in r}, key=lambda k: (k != 'arquivo', k))
with open(os.path.join(SAIDA, 'inventario.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=campos); w.writeheader(); w.writerows(linhas)
print(len(linhas), 'fotos inventariadas')
