import SwiftUI

struct CharacterSelectionView: View {
    @StateObject private var store = CharacterStore()
    @State private var isCreatingCharacter = false

    var body: some View {
        NavigationStack {
            Group {
                if store.characters.isEmpty {
                    ContentUnavailableView {
                        Label("Таверна пока пуста", systemImage: "person.3")
                    } description: {
                        Text("Создай первого персонажа, и здесь появится его карточка.")
                    } actions: {
                        Button {
                            isCreatingCharacter = true
                        } label: {
                            Label("Создать персонажа", systemImage: "plus")
                        }
                        .buttonStyle(.borderedProminent)
                    }
                } else {
                    List {
                        ForEach(store.characters) { character in
                            NavigationLink(value: character) {
                                CharacterRow(character: character)
                            }
                        }
                        .onDelete(perform: store.delete)
                    }
                    .listStyle(.insetGrouped)
                }
            }
            .navigationTitle("Таверна")
            .navigationDestination(for: TavernCharacter.self) { character in
                CharacterDetailView(character: character)
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        isCreatingCharacter = true
                    } label: {
                        Image(systemName: "plus")
                    }
                    .accessibilityLabel("Создать персонажа")
                }
            }
            .sheet(isPresented: $isCreatingCharacter) {
                NewCharacterView { character in
                    store.add(character)
                }
            }
        }
    }
}

private struct CharacterRow: View {
    let character: TavernCharacter

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "person.crop.circle.fill")
                .font(.system(size: 34))
                .foregroundStyle(.secondary)

            VStack(alignment: .leading, spacing: 4) {
                Text(character.name)
                    .font(.headline)
                Text("\(character.ancestry) • \(character.characterClass)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Text("Уровень \(character.level) · \(character.edition.title)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
    }
}
