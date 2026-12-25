/** Separate registrations let the preview and production modules share one Home Assistant frontend. */
export const IS_PREVIEW = import.meta.env.MODE === 'preview';
export const CARD_TAG = IS_PREVIEW ? 'heat-pump-3d-card-preview' : 'heat-pump-3d-card';
export const EDITOR_TAG = CARD_TAG + '-editor';
export const HUD_TAG = IS_PREVIEW ? 'hp3d-preview-hud' : 'hp3d-hud';
export const CARD_NAME = IS_PREVIEW ? 'Heat Pump 3D Card Preview' : 'Heat Pump 3D Card';
export const ENGINEER_KEY = IS_PREVIEW ? 'hp3d.preview.engineer' : 'hp3d.engineer';
export const VIEW_KEY = IS_PREVIEW ? 'hp3d.preview.view' : 'hp3d.view';
export const WIZARD_TAG = CARD_TAG + '-wizard';
export const HINT_TAG = CARD_TAG + '-hint';
