import SwiftUI

struct CharacterDetailView: View {
    let character: TavernCharacter

    var body: some View {
        List {
            Section("Персонаж") {
                LabeledContent("Имя", value: character.name)
                LabeledContent("Народ", value: character.ancestry.isEmpty ? "Не указан" : character.ancestry)
                LabeledContent("Класс", value: character.characterClass.isEmpty ? "Не указан" : character.characterClass)
                LabeledContent("Уровень", value: "\(character.level)")
                LabeledContent("Редакция", value: character.edition.title)
            }

            Section {
                Text("Это первая основа карточки. Характеристики, навыки, инвентарь и боевые механики будут перенесены отдельными этапами после сверки с данными веб-Tavern.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle(character.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}
