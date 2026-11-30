// O ícone da barra abre o jogo na aba do YouTube. Fora dele, abre um tutorial.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, 'tecla-certa');
  } catch {
    chrome.tabs.create({ url: 'https://www.youtube.com/watch?v=sl9KwTY6Iag' });
  }
});
