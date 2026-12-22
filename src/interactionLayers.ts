export interface InteractionInputs {
  mobileViewport: boolean;
  railOpen: boolean;
  hasSelectedEvent: boolean;
  hasEventGroup: boolean;
  searchOpen: boolean;
  sourcesOpen: boolean;
  observing: boolean;
  helpOpen: boolean;
  onboardingOpen: boolean;
  commandOpen: boolean;
  waitlistOpen: boolean;
  langHubOpen: boolean;
  rocheAlertOpen: boolean;
}

export interface InteractionLayers {
  /** Blocking modal dialogs (or mobile full-sheet rail) that cover the globe. */
  hasModalDialog: boolean;
  /** Lightweight floating popovers that temporarily suppress globe hover to avoid overlap. */
  hasFloatingPopover: boolean;
  /** Non-blocking side workspaces (Reader, place group rail, search bar) parallel to the globe. */
  hasSideWorkspace: boolean;
  /** Whether desktop globe markers may open hover previews. Never blocked by side workspaces. */
  canHoverGlobeMarkers: boolean;
  /** Whether zoom-out may automatically subdue edge chrome or show the idle onboarding pill. */
  canAutoSubdueChrome: boolean;
  /** Whether WebGL rendering pauses behind a modal overlay or alert dialog. */
  scenePaused: boolean;
}

export function deriveInteractionLayers(input: InteractionInputs): InteractionLayers {
  const hasModalDialog = Boolean(
    input.sourcesOpen
    || input.observing
    || input.helpOpen
    || input.onboardingOpen
    || input.commandOpen
    || (input.mobileViewport && input.railOpen),
  );
  const hasFloatingPopover = Boolean(input.waitlistOpen || input.langHubOpen);
  const hasSideWorkspace = Boolean(input.hasSelectedEvent || input.hasEventGroup || input.searchOpen);
  const canHoverGlobeMarkers = !input.mobileViewport && !hasModalDialog && !hasFloatingPopover;
  const canAutoSubdueChrome = !hasModalDialog && !hasFloatingPopover && !hasSideWorkspace;
  const scenePaused = Boolean(hasModalDialog || input.rocheAlertOpen);

  return {
    hasModalDialog,
    hasFloatingPopover,
    hasSideWorkspace,
    canHoverGlobeMarkers,
    canAutoSubdueChrome,
    scenePaused,
  };
}
