import SwiftUI

struct NewCharacterView: View {
    @Environment(\.dismiss) private var dismiss
    let onCreate: (TavernCharacter) -> Void

    @State private var name = ""
    @State private var ancestry = ""
    @State private var characterClass = ""
    @State private var level = 1
    @State private var edition: RulesEdition = .fifth2024

    var body: some View {
        NavigationStack {
            Form {
                Section("Персонаж") {
                    TextField("Имя персонажа", text: $name)
                    TextField("Народ", text: $ancestry)
                    TextField("Класс", text: $characterClass)
                    Stepper("Уровень: \(level)", value: $level, in: 1...20)
                }

                Section("Правила") {
                    Picker("Редакция", selection: $edition) {
                        ForEach(RulesEdition.allCases) { option in
                            Text(option.title).tag(option)
                        }
                    }
                }
            }
            .navigationTitle("Новый персонаж")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Отмена") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Создать") {
                        let character = TavernCharacter.makeNew(
                            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                            ancestry: ancestry.trimmingCharacters(in: .whitespacesAndNewlines),
                            characterClass: characterClass.trimmingCharacters(in: .whitespacesAndNewlines),
                            level: level,
                            edition: edition,
                            slot: 0
                        )
                        onCreate(character)
                        dismiss()
                    }
                    .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}
