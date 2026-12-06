import Foundation

enum RulesEdition: String, CaseIterable, Codable, Hashable, Identifiable {
    case fifth2014 = "2014"
    case fifth2024 = "2024"

    var id: String { rawValue }
    var title: String { "D&D 5e (\(rawValue))" }
}

struct TavernCharacter: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var name: String
    var ancestry: String
    var characterClass: String
    var level: Int
    var edition: RulesEdition
    var updatedAt: Date = Date()
}
