import SwiftUI
import UniformTypeIdentifiers

struct CharacterSelectionView: View {
    @StateObject private var store = CharacterStore()
    @State private var isCreatingCharacter = false
    @State private var isImportingSave = false
    @State private var importMessage: String?

    var body: some View {
        NavigationStack {
            Group {
                if store.characters.isEmpty {
                    ContentUnavailableView {
                        Label("Таверна пока пуста", systemImage: "person.3")
                    } description: {
                        Text("Создай персонажа или импортируй сохранение из веб-Tavern.")
                    } actions: {
                        Button {
                            isCreatingCharacter = true
                        } label: {
                            Label("Создать персонажа", systemImage: "plus")
                        }
                        .buttonStyle(.borderedProminent)

                        Button("Импортировать сохранение") {
                            isImportingSave = true
                        }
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
                    Menu {
                        Button {
                            isCreatingCharacter = true
                        } label: {
                            Label("Создать персонажа", systemImage: "plus")
                        }
                        Button {
                            isImportingSave = true
                        } label: {
                            Label("Импортировать сохранение", systemImage: "square.and.arrow.down")
                        }
                        .disabled(store.characters.count >= 5)
                    } label: {
                        Image(systemName: "plus")
                    }
                    .accessibilityLabel("Действия с персонажами")
                }
            }
            .sheet(isPresented: $isCreatingCharacter) {
                NewCharacterView { character in
                    store.add(character)
                }
            }
            .fileImporter(
                isPresented: $isImportingSave,
                allowedContentTypes: [.json],
                allowsMultipleSelection: false
            ) { result in
                switch result {
                case .success(let urls):
                    guard let url = urls.first else { return }
                    let didAccess = url.startAccessingSecurityScopedResource()
                    defer {
                        if didAccess { url.stopAccessingSecurityScopedResource() }
                    }
                    do {
                        try store.importSave(from: Data(contentsOf: url))
                        importMessage = "Персонажи импортированы. Исходные поля сохранены, даже если iOS-версия пока не умеет их отображать."
                    } catch {
                        importMessage = error.localizedDescription
                    }
                case .failure(let error):
                    importMessage = error.localizedDescription
                }
            }
            .alert("Импорт Tavern", isPresented: Binding(
                get: { importMessage != nil },
                set: { if !$0 { importMessage = nil } }
            )) {
                Button("Понятно", role: .cancel) { importMessage = nil }
            } message: {
                Text(importMessage ?? "")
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
                Text("Уровень \(character.level) · \(character.editionTitle)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Text("\(character.items.count) предм.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }
}
