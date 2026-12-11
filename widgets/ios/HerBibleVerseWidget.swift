import WidgetKit
import SwiftUI

// Her Bible — iOS Home Screen & Lock Screen Verse-of-the-Day Widget.
// Reads the JSON written by modules/expo-ios-widget into the shared App Group
// UserDefaults and switches morning/evening at the app's canonical 18:00 / 04:00
// boundary. Tapping any widget opens herbible://verse-of-day.

private let appGroupId = "group.com.holy.bible.kjv.audio.prayer"
private let storageKey = "herbible:verseWidget:v1"
private let deepLinkUrl = URL(string: "herbible://verse-of-day")!

struct VerseSegmentPayload: Codable {
  let verse: String
  let reference: String
  let bg: String?
}

struct DaySegmentsPayload: Codable {
  let morning: VerseSegmentPayload?
  let evening: VerseSegmentPayload?
}

struct WidgetVersePayload: Codable {
  let morning: VerseSegmentPayload?
  let evening: VerseSegmentPayload?
  let byYmd: [String: DaySegmentsPayload]?
  let amenLabel: String?
}

struct VerseEntry: TimelineEntry {
  let date: Date
  let verse: String
  let reference: String
  let isEvening: Bool
  let amenLabel: String
}

private func isEveningHour(_ date: Date) -> Bool {
  let hour = Calendar.current.component(.hour, from: date)
  return hour >= 18 || hour < 4
}

private func loadPayload() -> WidgetVersePayload? {
  guard let defaults = UserDefaults(suiteName: appGroupId),
        let raw = defaults.string(forKey: storageKey),
        let data = raw.data(using: .utf8) else {
    return nil
  }
  return try? JSONDecoder().decode(WidgetVersePayload.self, from: data)
}

private func effectiveYmd(_ date: Date) -> String {
  let cal = Calendar.current
  let hour = cal.component(.hour, from: date)
  let effDate = (hour < 4) ? (cal.date(byAdding: .day, value: -1, to: date) ?? date) : date
  let comps = cal.dateComponents([.year, .month, .day], from: effDate)
  return String(format: "%04d-%02d-%02d", comps.year ?? 2026, comps.month ?? 1, comps.day ?? 1)
}

private func resolveSegment(
  evening: Bool,
  daySegs: DaySegmentsPayload?,
  payload: WidgetVersePayload?
) -> VerseSegmentPayload? {
  if evening {
    if let s = daySegs?.evening { return s }
    if let s = daySegs?.morning { return s }
    if let s = payload?.evening { return s }
    return payload?.morning
  } else {
    if let s = daySegs?.morning { return s }
    if let s = daySegs?.evening { return s }
    if let s = payload?.morning { return s }
    return payload?.evening
  }
}

private func makeEntry(for date: Date) -> VerseEntry {
  let evening = isEveningHour(date)
  let payload = loadPayload()
  let daySegs: DaySegmentsPayload? = payload?.byYmd?[effectiveYmd(date)]
  let seg: VerseSegmentPayload? = resolveSegment(
    evening: evening,
    daySegs: daySegs,
    payload: payload
  )
  let verseText: String = seg?.verse ?? "Be still, and know that I am God."
  let refText: String = seg?.reference ?? "Psalm 46:10"
  let amenText: String = payload?.amenLabel ?? "Amen"
  return VerseEntry(
    date: date,
    verse: verseText,
    reference: refText,
    isEvening: evening,
    amenLabel: amenText
  )
}

struct HerBibleVerseProvider: TimelineProvider {
  func placeholder(in context: Context) -> VerseEntry {
    VerseEntry(
      date: Date(),
      verse: "Be still, and know that I am God.",
      reference: "Psalm 46:10",
      isEvening: false,
      amenLabel: "Amen"
    )
  }

  func getSnapshot(in context: Context, completion: @escaping (VerseEntry) -> Void) {
    completion(makeEntry(for: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<VerseEntry>) -> Void) {
    let now = Date()
    let cal = Calendar.current
    var entries: [VerseEntry] = [makeEntry(for: now)]

    // Schedule the next morning/evening boundary refresh (04:00 or 18:00 local).
    let hour = cal.component(.hour, from: now)
    var nextDate: Date?
    if hour < 4 {
      nextDate = cal.date(bySettingHour: 4, minute: 0, second: 5, of: now)
    } else if hour < 18 {
      nextDate = cal.date(bySettingHour: 18, minute: 0, second: 5, of: now)
    } else if let tomorrow = cal.date(byAdding: .day, value: 1, to: now) {
      nextDate = cal.date(bySettingHour: 4, minute: 0, second: 5, of: tomorrow)
    }
    if let next = nextDate, next > now {
      entries.append(makeEntry(for: next))
    }

    let fallbackRefresh: Date = cal.date(byAdding: .hour, value: 6, to: now) ?? now.addingTimeInterval(21600)
    let refreshAfter: Date = nextDate ?? fallbackRefresh
    completion(Timeline(entries: entries, policy: .after(refreshAfter)))
  }
}

struct HerBibleVerseWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: VerseEntry

  private var gradientColors: [Color] {
    if entry.isEvening {
      return [Color(red: 0.23, green: 0.17, blue: 0.36), Color(red: 0.44, green: 0.34, blue: 0.63)]
    }
    return [Color(red: 0.91, green: 0.33, blue: 0.48), Color(red: 0.68, green: 0.25, blue: 0.44)]
  }

  var body: some View {
    Group {
      if #available(iOSApplicationExtension 16.0, *), family == .accessoryRectangular {
        lockScreenView
      } else {
        homeScreenView
      }
    }
    .widgetURL(deepLinkUrl)
  }

  @available(iOSApplicationExtension 16.0, *)
  private var lockScreenView: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(entry.reference)
        .font(.caption2.weight(.semibold))
        .lineLimit(1)
      Text(entry.verse)
        .font(.caption)
        .lineLimit(3)
        .minimumScaleFactor(0.75)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .clearContainerBackgroundCompat()
  }

  private var homeScreenView: some View {
    ZStack {
      if #unavailable(iOSApplicationExtension 17.0) {
        LinearGradient(
          gradient: Gradient(colors: gradientColors),
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        )
      }
      VStack(alignment: .leading, spacing: family == .systemSmall ? 4 : 6) {
        HStack {
          Text("HER BIBLE")
            .font(.system(size: 10, weight: .bold))
            .tracking(1.1)
            .foregroundColor(.white.opacity(0.82))
          Spacer()
          Image(systemName: entry.isEvening ? "moon.stars.fill" : "sun.max.fill")
            .font(.system(size: 12))
            .foregroundColor(.white.opacity(0.85))
        }
        Spacer(minLength: 2)
        Text(entry.verse)
          .font(.system(size: family == .systemSmall ? 13 : 15, weight: .medium, design: .serif))
          .foregroundColor(.white)
          .lineLimit(family == .systemSmall ? 5 : 4)
          .minimumScaleFactor(family == .systemSmall ? 0.72 : 0.78)
        Spacer(minLength: 2)
        HStack {
          Text(entry.reference)
            .font(.system(size: 11, weight: .semibold))
            .foregroundColor(.white.opacity(0.9))
            .lineLimit(1)
            .minimumScaleFactor(0.85)
          Spacer()
          if family == .systemMedium {
            Text(entry.amenLabel)
              .font(.system(size: 11, weight: .bold))
              .foregroundColor(.white)
              .padding(.horizontal, 10)
              .padding(.vertical, 3)
              .background(Color.white.opacity(0.22))
              .clipShape(Capsule())
          }
        }
      }
      .padding(family == .systemSmall ? 12 : 14)
    }
    .containerBackgroundCompat(gradientColors: gradientColors)
  }
}

private extension View {
  @ViewBuilder
  func containerBackgroundCompat(gradientColors: [Color]) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      self.containerBackground(for: .widget) {
        LinearGradient(
          gradient: Gradient(colors: gradientColors),
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        )
      }
    } else {
      self
    }
  }

  @ViewBuilder
  func clearContainerBackgroundCompat() -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      self.containerBackground(for: .widget) {
        Color.clear
      }
    } else {
      self
    }
  }
}

@main
struct HerBibleVerseWidgetBundle: WidgetBundle {
  var body: some Widget {
    HerBibleVerseWidget()
  }
}

struct HerBibleVerseWidget: Widget {
  let kind: String = "HerBibleVerseWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: HerBibleVerseProvider()) { entry in
      HerBibleVerseWidgetView(entry: entry)
    }
    .configurationDisplayName("Verse of the Day")
    .description("Today's Bible verse on your Home Screen or Lock Screen.")
    .supportedFamilies(supportedFamilies)
    .contentMarginsDisabledCompat()
  }

  private var supportedFamilies: [WidgetFamily] {
    if #available(iOSApplicationExtension 16.0, *) {
      return [.systemSmall, .systemMedium, .accessoryRectangular]
    }
    return [.systemSmall, .systemMedium]
  }
}

private extension WidgetConfiguration {
  func contentMarginsDisabledCompat() -> some WidgetConfiguration {
    if #available(iOSApplicationExtension 17.0, *) {
      return self.contentMarginsDisabled()
    }
    return self
  }
}
