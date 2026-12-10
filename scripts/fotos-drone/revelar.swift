// Revelação consistente dos DNG do ensaio (Core Image, motor RAW do macOS, na GPU).
//   swiftc -O revelar.swift -o revelar && ./revelar <pasta-dng> <pasta-saida> <lista.txt|todas> [--largura N] [--sem-lente] [--info]
// • Um só balanço de branco para a série (mediana do "as shot" de todas as fotos), exposição normalizada pela
//   exposição de cada disparo (tempo × ISO, contra a mediana da série): a mesma luz da cena vira o mesmo valor.
// • Correção de lente do DNG (distorção/vinheta da DJI) aplicada UMA vez aqui; a fotogrametria só ajusta o resíduo.
// • Saída JPEG sRGB (q 0,95) SEM metadados (nada de GPS nas cópias). Originais só lidos.
// • --info: só imprime, por foto, o balanço "as shot", a exposição e se há correção de lente disponível.
import Foundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
guard a.count >= 4 else { print("uso: swift revelar.swift <dng> <saida> <lista|todas> [--largura N] [--sem-lente] [--info]"); exit(1) }
let origem = URL(fileURLWithPath: a[1]), saida = URL(fileURLWithPath: a[2])
let largura = a.firstIndex(of: "--largura").map { Int(a[$0 + 1])! }
let semLente = a.contains("--sem-lente"), soInfo = a.contains("--info")
var nomes = try FileManager.default.contentsOfDirectory(atPath: origem.path).filter { $0.uppercased().hasSuffix(".DNG") }.sorted()
if a[3] != "todas" { let pedidas = Set(try String(contentsOfFile: a[3], encoding: .utf8).split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }); nomes = nomes.filter { pedidas.contains($0) } }
try FileManager.default.createDirectory(at: saida, withIntermediateDirectories: true)

func exposicao(_ url: URL) -> Double {
  guard let s = CGImageSourceCreateWithURL(url as CFURL, nil), let p = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [String: Any],
        let e = p[kCGImagePropertyExifDictionary as String] as? [String: Any] else { return 1 }
  let t = e[kCGImagePropertyExifExposureTime as String] as? Double ?? 1
  let iso = (e[kCGImagePropertyExifISOSpeedRatings as String] as? [Double])?.first ?? 100
  let f = e[kCGImagePropertyExifFNumber as String] as? Double ?? 1.8
  return t * iso / (f * f)
}
// 1ª passada: balanço "as shot" e exposição de cada foto
var temps: [Double] = [], tints: [Double] = [], bases: [Double] = [], exps: [String: Double] = [:]
for n in nomes {
  let u = origem.appendingPathComponent(n)
  guard let f = CIRAWFilter(imageURL: u) else { print("sem RAW: \(n)"); continue }
  temps.append(Double(f.neutralTemperature)); tints.append(Double(f.neutralTint)); bases.append(Double(f.baselineExposure)); exps[n] = exposicao(u)
  if soInfo { print(n, "temp", f.neutralTemperature, "tint", f.neutralTint, "exp", exps[n]!, "lente", f.isLensCorrectionSupported, "base", f.baselineExposure) }
}
if soInfo { exit(0) }
func mediana(_ v: [Double]) -> Double { let s = v.sorted(); return s.isEmpty ? 0 : s[s.count / 2] }
// a "exposição de base" que a DJI grava varia de foto para foto (tom automático): fica a mesma para a série toda
let temp = mediana(temps), tint = mediana(tints), base = mediana(bases), expRef = mediana(Array(exps.values))
print("balanço da série: \(Int(temp)) K, tint \(String(format: "%.1f", tint)); base \(base) EV; exposição de referência \(expRef)")
let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.extendedLinearSRGB)!])
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
var registro: [[String: Any]] = []
for n in nomes {
  let u = origem.appendingPathComponent(n)
  guard let f = CIRAWFilter(imageURL: u), let e = exps[n] else { continue }
  f.neutralTemperature = Float(temp); f.neutralTint = Float(tint); f.baselineExposure = Float(base)
  let ev = log2(expRef / e)                    // mais luz captada que a referência → escurece, e vice-versa
  f.exposure = Float(ev)
  f.isLensCorrectionEnabled = !semLente && f.isLensCorrectionSupported
  guard var img = f.outputImage else { print("falhou: \(n)"); continue }
  if let L = largura, img.extent.width > CGFloat(L) {
    let s = CGFloat(L) / img.extent.width
    img = img.transformed(by: CGAffineTransform(scaleX: s, y: s), highQualityDownsample: true)
  }
  let destino = saida.appendingPathComponent((n as NSString).deletingPathExtension + ".jpg")
  // sem propriedades de origem: o CIImage do RAW carrega EXIF/GPS/XMP e o JPEG os copiaria — zera tudo
  img = img.settingProperties([:])
  try ctx.writeJPEGRepresentation(of: img, to: destino, colorSpace: srgb, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.95])
  registro.append(["arquivo": n, "ev": ev, "lente": f.isLensCorrectionEnabled, "largura": Int(img.extent.width), "altura": Int(img.extent.height)])
}
let j = try JSONSerialization.data(withJSONObject: ["temperatura": temp, "tint": tint, "base_ev": base, "exposicao_ref": expRef, "fotos": registro], options: [.prettyPrinted])
try j.write(to: saida.appendingPathComponent("revelacao.json"))
print("\(registro.count) reveladas em \(saida.path)")
