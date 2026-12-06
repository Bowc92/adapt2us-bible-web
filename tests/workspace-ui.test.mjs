import test from 'node:test';import assert from 'node:assert/strict';import {normalizeUI} from '../src/workspace-ui.js';
test('workspace settings clamp and validate independent of journal data',()=>{assert.equal(normalizeUI({width:100,height:0}).width,48);assert.equal(normalizeUI({width:100,height:0}).height,35);assert.deepEqual(normalizeUI({pins:['study','study','fake','journal']}).pins,['study','journal']);assert.equal(normalizeUI(null).width,36);});
import {preferredTab,LAYOUTS} from '../src/workspace-ui.js';
test('adaptive presets and study tab validation',()=>{assert.equal(preferredTab('Commentary'),'Commentary');assert.equal(preferredTab('bad'),'Interlinear');assert.equal(LAYOUTS.research.width,48);assert.equal(LAYOUTS.reading.height,35);});
