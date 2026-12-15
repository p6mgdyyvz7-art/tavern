import Foundation

enum RulesEdition: String, CaseIterable, Codable, Hashable, Identifiable {
    case fifth2014 = "2014"
    case fifth2024 = "2024"

    var id: String { rawValue }
    var title: String { "D&D 5e (\(rawValue))" }

    static func from(rulesetID: String?) -> RulesEdition? {
        switch rulesetID {
        case "dnd5e-2014": return .fifth2014
        case "dnd5e-2024": return .fifth2024
        default: return nil
        }
    }
}

/// One character slot in the web Tavern save format.
/// Unknown nested fields remain in JSONValue dictionaries and are round-tripped.
struct TavernCharacter: Identifiable, Codable, Hashable {
    var id: String
    var slot: Int
    var character: [String: JSONValue]
    var capacity: Int
    var items: [JSONValue]
    var equipment: [String: JSONValue]
    var effects: [JSONValue]
    var extraFields: [String: JSONValue]

    var name: String { character["name"]?.stringValue ?? "Безымянный искатель" }
    var ancestry: String { character["species"]?.stringValue ?? "Народ не указан" }
    var characterClass: String { character["class"]?.stringValue ?? "Класс не указан" }
    var level: Int { Int(character["level"]?.numberValue ?? 1) }
    var experience: Int { Int(character["experience"]?.numberValue ?? 0) }

    var edition: RulesEdition? {
        RulesEdition.from(rulesetID: character["build"]?.objectValue?["rulesetId"]?.stringValue)
    }

    var editionTitle: String { edition?.title ?? "Редакция не указана" }
    var stats: [String: JSONValue] { character["stats"]?.objectValue ?? [:] }

    init(
        id: String,
        slot: Int,
        character: [String: JSONValue],
        capacity: Int = 12,
        items: [JSONValue] = [],
        equipment: [String: JSONValue] = [:],
        effects: [JSONValue] = [],
        extraFields: [String: JSONValue] = [:]
    ) {
        self.id = id
        self.slot = slot
        self.character = character
        self.capacity = capacity
        self.items = items
        self.equipment = equipment
        self.effects = effects
        self.extraFields = extraFields
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        let object = try container.decode([String: JSONValue].self)
        id = object["id"]?.stringValue ?? UUID().uuidString
        slot = Int(object["slot"]?.numberValue ?? 0)
        character = object["character"]?.objectValue ?? [:]
        capacity = Int(object["capacity"]?.numberValue ?? 12)
        items = object["items"]?.arrayValue ?? []
        equipment = object["equipment"]?.objectValue ?? [:]
        effects = object["effects"]?.arrayValue ?? []
        let knownKeys: Set<String> = ["id", "slot", "character", "capacity", "items", "equipment", "effects"]
        extraFields = object.filter { !knownKeys.contains($0.key) }
    }

    func encode(to encoder: Encoder) throws {
        var object = extraFields
        object["id"] = .string(id)
        object["slot"] = .number(Double(slot))
        object["character"] = .object(character)
        object["capacity"] = .number(Double(capacity))
        object["items"] = .array(items)
        object["equipment"] = .object(equipment)
        object["effects"] = .array(effects)
        var container = encoder.singleValueContainer()
        try container.encode(JSONValue.object(object))
    }

    static func makeNew(
        name: String,
        ancestry: String,
        characterClass: String,
        level: Int,
        edition: RulesEdition,
        slot: Int
    ) -> TavernCharacter {
        let stats: [String: JSONValue] = [
            "СИЛ": .number(10), "ЛОВ": .number(10), "ТЕЛ": .number(10),
            "ИНТ": .number(10), "МДР": .number(10), "ХАР": .number(10)
        ]
        let character: [String: JSONValue] = [
            "name": .string(name),
            "species": .string(ancestry),
            "class": .string(characterClass),
            "level": .number(Double(level)),
            "experience": .number(0),
            "notes": .string(""),
            "baseAC": .number(10),
            "initiative": .number(0),
            "stats": .object(stats),
            "build": .object(["rulesetId": .string("dnd5e-\(edition.rawValue)")])
        ]
        return TavernCharacter(id: UUID().uuidString, slot: slot, character: character)
    }
}
