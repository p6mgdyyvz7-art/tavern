import SwiftUI

struct CharacterDetailView: View {
    let character: TavernCharacter

    private var equippedItems: [(String, JSONValue)] {
        character.equipment
            .filter { $0.value != .null }
            .sorted { $0.key.localizedCompare($1.key) == .orderedAscending }
    }

    private var spellcasting: [String: JSONValue] {
        character.character["spellcasting"]?.objectValue ?? [:]
    }

    var body: some View {
        List {
            Section("Персонаж") {
                LabeledContent("Имя", value: character.name)
                LabeledContent("Народ", value: character.ancestry)
                LabeledContent("Класс", value: character.characterClass)
                LabeledContent("Уровень", value: "\(character.level)")
                LabeledContent("Опыт", value: "\(character.experience) XP")
                LabeledContent("Редакция", value: character.editionTitle)
                if let background = character.character["background"]?.stringValue {
                    LabeledContent("Предыстория", value: background)
                }
            }

            if !character.stats.isEmpty {
                Section("Характеристики") {
                    ForEach(["СИЛ", "ЛОВ", "ТЕЛ", "ИНТ", "МДР", "ХАР"], id: \.self) { key in
                        if let value = character.stats[key]?.numberValue {
                            LabeledContent(key, value: String(Int(value)))
                        }
                    }
                }
            }

            Section("Перенесённые данные") {
                LabeledContent("Предметы в сумке", value: "\(character.items.count)")
                LabeledContent("Экипировано", value: "\(equippedItems.count)")
                LabeledContent("Эффекты", value: "\(character.effects.count)")
                if let features = character.character["features"]?.arrayValue {
                    LabeledContent("Особенности", value: "\(features.count)")
                }
                if let cantrips = spellcasting["cantrips"]?.arrayValue {
                    LabeledContent("Заговоры", value: "\(cantrips.count)")
                }
                if let spells = spellcasting["knownSpells"]?.arrayValue {
                    LabeledContent("Известные заклинания", value: "\(spells.count)")
                }
            }

            if !equippedItems.isEmpty {
                Section("Экипировка") {
                    ForEach(Array(equippedItems.enumerated()), id: \.offset) { entry in
                        LabeledContent(
                            entry.element.key,
                            value: entry.element.value.objectValue?["name"]?.stringValue ?? "Предмет"
                        )
                    }
                }
            }

            if let notes = character.character["notes"]?.stringValue, !notes.isEmpty {
                Section("Заметки") {
                    Text(notes)
                }
            }

            if let biography = character.character["biography"]?.stringValue, !biography.isEmpty {
                Section("История") {
                    Text(biography)
                }
            }
        }
        .navigationTitle(character.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}
