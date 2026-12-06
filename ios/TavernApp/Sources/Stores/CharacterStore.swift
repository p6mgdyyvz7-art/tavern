import Foundation
import Combine

@MainActor
final class CharacterStore: ObservableObject {
    @Published private(set) var characters: [TavernCharacter] = []

    private var fileURL: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("TavernCharacters.json")
    }

    init() {
        load()
    }

    func add(_ character: TavernCharacter) {
        characters.append(character)
        save()
    }

    func delete(at offsets: IndexSet) {
        characters.remove(atOffsets: offsets)
        save()
    }

    private func load() {
        guard
            let data = try? Data(contentsOf: fileURL),
            let decoded = try? JSONDecoder().decode([TavernCharacter].self, from: data)
        else {
            characters = []
            return
        }
        characters = decoded
    }

    private func save() {
        guard let data = try? JSONEncoder().encode(characters) else { return }
        try? data.write(to: fileURL, options: [.atomic])
    }
}
