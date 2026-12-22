import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveInteractionLayers } from '../src/interactionLayers.ts';

const base = {
  mobileViewport: false,
  railOpen: true,
  hasSelectedEvent: false,
  hasEventGroup: false,
  searchOpen: false,
  sourcesOpen: false,
  observing: false,
  helpOpen: false,
  onboardingOpen: false,
  commandOpen: false,
  waitlistOpen: false,
  langHubOpen: false,
  rocheAlertOpen: false,
};

test('side workspaces (Reader, eventGroup, search) never block globe hover previews or pause the scene', () => {
  for (const patch of [
    { hasSelectedEvent: true },
    { hasEventGroup: true },
    { searchOpen: true },
    { hasSelectedEvent: true, hasEventGroup: true, searchOpen: true },
  ]) {
    const layers = deriveInteractionLayers({ ...base, ...patch });
    assert.equal(layers.hasSideWorkspace, true);
    assert.equal(layers.hasModalDialog, false);
    assert.equal(layers.canHoverGlobeMarkers, true);
    assert.equal(layers.scenePaused, false);
    assert.equal(layers.canAutoSubdueChrome, false);
  }
});

test('modal dialogs and mobile full-sheet rail block globe hover and pause rendering', () => {
  for (const patch of [
    { sourcesOpen: true },
    { observing: true },
    { helpOpen: true },
    { onboardingOpen: true },
    { commandOpen: true },
    { mobileViewport: true, railOpen: true },
  ]) {
    const layers = deriveInteractionLayers({ ...base, ...patch });
    assert.equal(layers.hasModalDialog, true);
    assert.equal(layers.canHoverGlobeMarkers, false);
    assert.equal(layers.scenePaused, true);
    assert.equal(layers.canAutoSubdueChrome, false);
  }
});

test('floating popovers temporarily suppress globe hover without pausing the scene', () => {
  for (const patch of [{ langHubOpen: true }, { waitlistOpen: true }]) {
    const layers = deriveInteractionLayers({ ...base, ...patch });
    assert.equal(layers.hasFloatingPopover, true);
    assert.equal(layers.hasModalDialog, false);
    assert.equal(layers.canHoverGlobeMarkers, false);
    assert.equal(layers.scenePaused, false);
    assert.equal(layers.canAutoSubdueChrome, false);
  }
});

test('rocheAlertOpen pauses rendering without blocking globe layer flags unnecessarily', () => {
  const layers = deriveInteractionLayers({ ...base, rocheAlertOpen: true });
  assert.equal(layers.scenePaused, true);
  assert.equal(layers.hasModalDialog, false);
});
