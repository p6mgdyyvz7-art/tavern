import Foundation

/// Reads both supported formats:
/// 1. The single-character seed file in data/characters.
/// 2. The full "tavern-state" JSON exported from the web app's localStorage.
struct TavernSaveDocument: Codable, Hashable {
    private(set) var root: [String: JSONValue]

    var characters: [TavernCharacter] {
        if let values = root["characters"]?.arrayValue {
            return values.compactMap { value in
                guard let object = value.objectValue,
                      let data = try? JSONEncoder().encode(JSONValue.object(object)) else {
                    return nil
                }
                return try? JSONDecoder().decode(TavernCharacter.self, from: data)
            }
        }

        guard let character = root["character"]?.objectValue else { return [] }
        let starterID = character["starterCharacterId"]?.stringValue
        let activeID = root["activeCharacterId"]?.stringValue
        let id = activeID ?? starterID ?? "character-1"
        return [
            TavernCharacter(
                id: id,
                slot: 0,
                character: character,
                capacity: Int(root["capacity"]?.numberValue ?? 12),
                items: root["items"]?.arrayValue ?? [],
                equipment: root["equipment"]?.objectValue ?? [:],
                effects: root["effects"]?.arrayValue ?? []
            )
        ]
    }

    var activeCharacterID: String? {
        root["activeCharacterId"]?.stringValue ?? characters.first?.id
    }

    var starterCharacterDismissed: Bool {
        if case .bool(let value) = root["starterCharacterDismissed"] { return value }
        return false
    }

    var activeCharacter: TavernCharacter? {
        let id = activeCharacterID
        return characters.first(where: { $0.id == id }) ?? characters.first
    }

    init(root: [String: JSONValue]) {
        self.root = root
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        root = try container.decode([String: JSONValue].self)
    }

    init(data: Data) throws {
        root = try JSONDecoder().decode([String: JSONValue].self, from: data)
    }

    func encode(to encoder: Encoder) throws {
        try JSONValue.object(root).encode(to: encoder)
    }

    func encodedData(prettyPrinted: Bool = true) throws -> Data {
        let encoder = JSONEncoder()
        if prettyPrinted {
            encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        }
        return try encoder.encode(self)
    }

    func selectingCharacter(_ id: String) -> TavernSaveDocument {
        var copy = self
        guard let selected = characters.first(where: { $0.id == id }) else { return copy }
        copy.root["activeCharacterId"] = .string(id)
        copy.root["character"] = .object(selected.character)
        copy.root["capacity"] = .number(Double(selected.capacity))
        copy.root["items"] = .array(selected.items)
        copy.root["equipment"] = .object(selected.equipment)
        copy.root["effects"] = .array(selected.effects)
        return copy
    }

    mutating func replaceCharacters(_ newCharacters: [TavernCharacter], activeID: String?) {
        root["characters"] = .array(newCharacters.map { character in
            let data = (try? JSONEncoder().encode(character)) ?? Data()
            return (try? JSONDecoder().decode(JSONValue.self, from: data)) ?? .null
        })
        if let activeID, let selected = newCharacters.first(where: { $0.id == activeID }) {
            root["activeCharacterId"] = .string(activeID)
            root["character"] = .object(selected.character)
            root["capacity"] = .number(Double(selected.capacity))
            root["items"] = .array(selected.items)
            root["equipment"] = .object(selected.equipment)
            root["effects"] = .array(selected.effects)
        }
    }

    static var empty: TavernSaveDocument {
        TavernSaveDocument(root: [
            "version": .number(1),
            "characters": .array([]),
            "starterCharacterDismissed": .bool(false)
        ])
    }
}
