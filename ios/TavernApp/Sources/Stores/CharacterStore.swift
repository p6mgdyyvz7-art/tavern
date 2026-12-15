import Foundation
import Combine

@MainActor
final class CharacterStore: ObservableObject {
    @Published private(set) var document = TavernSaveDocument.empty

    var characters: [TavernCharacter] { document.characters }
    var activeCharacterID: String? { document.activeCharacterID }

    private var fileURL: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("TavernSave.json")
    }

    init() {
        load()
    }

    func add(_ draft: TavernCharacter) {
        guard characters.count < 5 else { return }
        var updated = characters
        var character = draft
        let occupied = Set(updated.map(\.slot))
        character.slot = (0..<5).first(where: { !occupied.contains($0) }) ?? updated.count
        updated.append(character)
        document.replaceCharacters(updated, activeID: character.id)
        save()
    }

    func delete(at offsets: IndexSet) {
        let oldCharacters = characters
        let removedIDs = Set(offsets.compactMap { oldCharacters.indices.contains($0) ? oldCharacters[$0].id : nil })
        var updated: [TavernCharacter] = []
        for (index, character) in oldCharacters.enumerated() where !offsets.contains(index) {
            updated.append(character)
        }
        let nextActive = activeCharacterID.flatMap { id in
            updated.contains(where: { $0.id == id }) ? id : updated.first?.id
        }
        document.replaceCharacters(updated, activeID: nextActive)
        save()
    }

    func importSave(from data: Data) throws {
        let imported = try TavernSaveDocument(data: data)
        guard !imported.characters.isEmpty else {
            throw ImportError.noCharacters
        }
        guard imported.characters.count <= 5 else {
            throw ImportError.tooManyCharacters
        }
        document = imported
        save()
    }

    func exportSave() throws -> Data {
        try document.encodedData()
    }

    private func load() {
        if let data = try? Data(contentsOf: fileURL),
           let saved = try? TavernSaveDocument(data: data) {
            document = saved
            return
        }

        if let seedURL = Bundle.main.url(forResource: "eiren", withExtension: "json"),
           let seedData = try? Data(contentsOf: seedURL),
           let seed = try? TavernSaveDocument(data: seedData) {
            document = seed
            save()
            return
        }

        document = .empty
    }

    private func save() {
        guard let data = try? document.encodedData() else { return }
        try? data.write(to: fileURL, options: [.atomic])
    }

    enum ImportError: LocalizedError {
        case noCharacters
        case tooManyCharacters

        var errorDescription: String? {
            switch self {
            case .noCharacters:
                return "В файле не найдено ни одного персонажа Tavern."
            case .tooManyCharacters:
                return "В файле больше пяти персонажей. Сначала сократи список в веб-Tavern."
            }
        }
    }
}
