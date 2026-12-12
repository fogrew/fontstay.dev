import CoreText
import Foundation

let families = Array(CommandLine.arguments.dropFirst())
let descriptors = families.map {
  CTFontDescriptorCreateWithAttributes(
    [kCTFontFamilyNameAttribute: $0, kCTFontDownloadableAttribute: true] as CFDictionary)
} as CFArray

var finished = false
CTFontDescriptorMatchFontDescriptorsWithProgressHandler(descriptors, nil) { state, progress in
  switch state {
  case .didFinish:
    finished = true
    return false
  case .didFailWithError:
    print("download failed: \(progress)")
    finished = true
    return false
  default:
    print("state \(state.rawValue) \(progress)")
    return true
  }
}

let deadline = Date().addingTimeInterval(600)
while !finished && Date() < deadline {
  RunLoop.main.run(until: Date().addingTimeInterval(1))
}
print(finished ? "done" : "timed out")

for name in ["PingFangSC-Regular", "PingFangTC-Regular", "PingFangHK-Regular"] {
  let font = CTFontCreateWithName(name as CFString, 12, nil)
  let url = CTFontCopyAttribute(font, kCTFontURLAttribute) as? URL
  print("\(name): \(url?.path ?? "none")")
}
