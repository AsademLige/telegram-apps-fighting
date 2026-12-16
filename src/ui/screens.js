export function showLoadedBattleScreen() {
  return new Promise(resolve => {
    setTimeout(() => {
      document.getElementById("game").classList.remove("battle-awaiting");
      document.getElementById("game").classList.add("battle-ready");
      document.getElementById("battle-loading-screen").classList.add("hidden");
      resolve();
    }, 1000);
  });
}
