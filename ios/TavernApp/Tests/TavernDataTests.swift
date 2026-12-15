import XCTest
@testable import Tavern

final class TavernDataTests: XCTestCase {
    func testStarterCharacterSeedKeepsCharacterAndInventoryData() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "eiren", withExtension: "json"))
        let data = try Data(contentsOf: url)
        let document = try TavernSaveDocument(data: data)

        XCTAssertEqual(document.characters.count, 1)
        let character = try XCTUnwrap(document.characters.first)
        XCTAssertEqual(character.id, "eiren-betweenstars")
        XCTAssertEqual(character.name, "Эйрен Междузвёздный")
        XCTAssertEqual(character.characterClass, "Бард")
        XCTAssertEqual(character.level, 3)
        XCTAssertEqual(character.edition, .fifth2014)
        XCTAssertEqual(character.items.count, 5)
        XCTAssertNotNil(character.equipment["Броня"])
        XCTAssertNotNil(character.character["spellcasting"])
        XCTAssertNotNil(character.character["build"])
    }

    func testWebSaveRoundTripPreservesUnknownNestedFields() throws {
        let json = """
        {
          "version": 1,
          "activeCharacterId": "hero-1",
          "characters": [{
            "id": "hero-1",
            "slot": 2,
            "character": {
              "name": "Тестовый герой",
              "species": "Эльф",
              "class": "Волшебник",
              "level": 4,
              "experience": 2300,
              "build": {"rulesetId": "dnd5e-2024"},
              "futureFeature": {"enabled": true, "values": [1, "two", null]}
            },
            "capacity": 40,
            "items": [{"id": 7, "name": "Верёвка", "qty": 2}],
            "equipment": {"Броня": {"name": "Кольчуга"}},
            "effects": [{"name": "Невидимость", "category": "combat", "turns": 3}]
          }],
          "futureRootField": {"keep": "me"}
        }
        """

        let original = try TavernSaveDocument(data: Data(json.utf8))
        let character = try XCTUnwrap(original.characters.first)
        XCTAssertEqual(character.name, "Тестовый герой")
        XCTAssertEqual(character.edition, .fifth2024)
        XCTAssertEqual(character.capacity, 40)
        XCTAssertEqual(character.items.count, 1)
        XCTAssertEqual(character.effects.count, 1)

        let encoded = try original.encodedData()
        let restored = try TavernSaveDocument(data: encoded)
        let restoredCharacter = try XCTUnwrap(restored.characters.first)

        XCTAssertEqual(restoredCharacter.character["futureFeature"], character.character["futureFeature"])
        XCTAssertEqual(restored.root["futureRootField"], original.root["futureRootField"])
        XCTAssertEqual(restoredCharacter.items, character.items)
        XCTAssertEqual(restoredCharacter.equipment, character.equipment)
        XCTAssertEqual(restoredCharacter.effects, character.effects)
    }
}
