import SwiftUI

struct CharacterDetailView: View {
    let character: TavernCharacter

    private struct EquipmentRow: Identifiable {
        let id: String
        let name: String
    }

    private var equippedItems: [EquipmentRow] {
        character.equipment
            .filter { $0.value != .null }
            .sorted { $0.key.localizedCompare($1.key) == .orderedAscending }
            .map { entry in
                EquipmentRow(
                    id: entry.key,
                    name: entry.value.objectValue?["name"]?.stringValue ?? "Предмет"
                )
            }
    }

    private var spellcasting: [String: JSONValue] {
        character.character["spellcasting"]?.objectValue ?? [:]
    }

    var body: some View {
        List {
            overviewSection
            statsSection
            importedDataSection
            equipmentSection
            notesSections
        }
        .navigationTitle(character.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var overviewSection: some View {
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
    }

    @ViewBuilder
    private var statsSection: some View {
        if !character.stats.isEmpty {
            Section("Характеристики") {
                ForEach(["СИЛ", "ЛОВ", "ТЕЛ", "ИНТ", "МДР", "ХАР"], id: \.self) { key in
                    if let value = character.stats[key]?.numberValue {
                        LabeledContent(key, value: String(Int(value)))
                    }
                }
            }
    }
    }

    private var importedDataSection: some View {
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
    }

    @ViewBuilder
    private var equipmentSection: some View {
        let items = equippedItems
        if !items.isEmpty {
            Section("Экипировка") {
                ForEach(items) { item in
                    LabeledContent(item.id, value: item.name)
                }
            }
        }
    }

    @ViewBuilder
    private var notesSections: some View {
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
}
