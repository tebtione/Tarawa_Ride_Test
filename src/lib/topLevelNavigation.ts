export type MainMenu = 'home' | 'activity' | 'account';

export function navigateTopLevelMenu(
  currentMenu: MainMenu,
  nextMenu: MainMenu,
  setActiveMenu: (menu: MainMenu) => void,
  scrollToTop: () => void
): void {
  if (currentMenu !== nextMenu) scrollToTop();
  setActiveMenu(nextMenu);
}
