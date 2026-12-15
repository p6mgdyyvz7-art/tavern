import XCTest
@testable import Tavern

final class WebExportCompatibilityTests: XCTestCase {
    func testTwoCharacterWebExportImportsWithoutLosingSlotData() throws {
        // Sanitized fixture shaped like a real Tavern browser export.
        // No personal character save is committed to the public repository.
        let json = """
        {
          "character": {"name": "Forest Test", "class": "Druid", "species": "Tiefling", "level": 1},
          "capacity": 12,
          "stacking": true,
          "items": [{"id": "potion", "name": "Healing Potion", "qty": 2}],
          "equipment": {},
          "effects": [],
          "library": {"categories": [], "templates": []},
          "activeCharacterId": "character-1",
          "characters": [
            {
              "id": "character-1",
              "slot": 0,
              "character": {
                "name": "Forest Test",
                "class": "Druid",
                "species": "Tiefling",
                "level": 1,
                "experience": 300,
                "build": {"rulesetId": "dnd5e-2024", "choices": {"circle": "land"}},
                "biography": {"origin": "A quiet forest"},
                "spellcasting": {"ability": "wisdom"}
              },
              "capacity": 12,
              "items": [{"id": "short-sword", "name": "Short Sword", "qty": 1}, {"id": "potion", "name": "Healing Potion", "qty": 2}],
              "equipment": {"Броня": {"name": "Кожаный доспех"}},
              "effects": []
            },
            {
              "id": "eiren-betweenstars",
              "slot": 1,
              "character": {
                "name": "Эйрен Междузвёздный",
                "class": "Бард",
                "species": "Полуэльф",
                "level": 3,
                "experience": 0,
                "build": {"rulesetId": "dnd5e-2014", "choices": {"college": "lore"}},
                "spellcasting": {"ability": "charisma"},
                "features": [{"name": "Вдохновение барда"}]
              },
              "capacity": 12,
              "items": [
                {"id": "dagger", "name": "Кинжал", "qty": 1},
                {"id": "costume", "name": "Костюм артиста", "qty": 1},
                {"id": "makeup", "name": "Набор для грима", "qty": 1},
                {"id": "kit", "name": "Дорожный набор", "qty": 1},
                {"id": "tuning-fork", "name": "Камертон последней ноты", "qty": 1}
              ],
              "equipment": {
                "Броня": {"name": "Кожаный доспех"},
                "Правая": {"name": "Рапира"},
                "Левая": {"name": "Лютня"}
              },
              "effects": []
            }
          ]
        }
        """

        let imported = try TavernSaveDocument(data: Data(json.utf8))
        XCTAssertEqual(imported.characters.count, 2)
        XCTAssertEqual(imported.activeCharacterID, "character-1")

        let druid = try XCTUnwrap(imported.characters.first { $0.id == "character-1" })
        XCTAssertEqual(druid.name, "Forest Test")
        XCTAssertEqual(druid.characterClass, "Druid")
        XCTAssertEqual(druid.level, 1)
        XCTAssertEqual(druid.experience, 300)
        XCTAssertEqual(druid.items.count, 2)
        XCTAssertEqual(druid.capacity, 12)
        XCTAssertNotNil(druid.character["spellcasting"])
        XCTAssertNotNil(druid.character["biography"])

        let bard = try XCTUnwrap(imported.characters.first { $0.id == "eiren-betweenstars" })
        XCTAssertEqual(bard.name, "Эйрен Междузвёздный")
        XCTAssertEqual(bard.characterClass, "Бард")
        XCTAssertEqual(bard.level, 3)
        XCTAssertEqual(bard.items.count, 5)
        XCTAssertEqual(bard.equipment["Правая"]?.objectValue?["name"]?.stringValue, "Рапира")
        XCTAssertEqual(bard.equipment["Левая"]?.objectValue?["name"]?.stringValue, "Лютня")
        XCTAssertNotNil(bard.character["features"])

        let encoded = try imported.encodedData()
        let restored = try TavernSaveDocument(data: encoded)
        XCTAssertEqual(restored.characters.count, 2)
        XCTAssertEqual(restored.activeCharacterID, "character-1")
        XCTAssertEqual(restored.root["stacking"], imported.root["stacking"])
        XCTAssertEqual(restored.root["library"], imported.root["library"])
        XCTAssertEqual(restored.characters.first { $0.id == "eiren-betweenstars"}?.items.count, 5)
    }
}
