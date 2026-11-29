import ExpoModulesCore
import Foundation
import WidgetKit

// Writes the serialized daily-verse payload to the shared App Group
// UserDefaults and asks WidgetKit to refresh all Her Bible widgets immediately.
public class ExpoIosWidgetModule: Module {
  private static let appGroup = "group.com.holy.bible.kjv.audio.prayer"
  private static let storageKey = "herbible:verseWidget:v1"

  public func definition() -> ModuleDefinition {
    Name("ExpoIosWidget")

    AsyncFunction("setVersePayload") { (payloadJson: String) -> Bool in
      guard let defaults = UserDefaults(suiteName: Self.appGroup) else {
        return false
      }
      defaults.set(payloadJson, forKey: Self.storageKey)
      defaults.synchronize()
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
      return true
    }
  }
}
