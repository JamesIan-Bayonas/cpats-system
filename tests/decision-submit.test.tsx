import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionSubmit } from '../src/components/ui/DecisionSubmit';

test('submission labels identify the office decision and revision destination', () => {
  const render = (props: React.ComponentProps<typeof DecisionSubmit>) =>
    renderToStaticMarkup(<DecisionSubmit {...props} />);
  assert.match(render({ office: 'business', action: '', pending: false }), /disabled.*Select a decision/);
  assert.match(render({ office: 'business', action: 'APPROVE', pending: false }), /Approve &amp; Forward/);
  assert.match(render({ office: 'business', action: 'APPROVE', revision: true, pending: false }), /Resubmit to Admin/);
  assert.match(render({ office: 'admin', action: 'APPROVE', pending: false }), /Approve Request/);
  assert.match(render({ office: 'admin', action: 'DECLINE', pending: false }), /Decline Request/);
  assert.match(render({ office: 'admin', action: 'DECLINE', pending: true }), /disabled.*Declining/);
  assert.match(render({ office: 'business', action: 'RETURN_FOR_CORRECTION', revision: true, pending: false }), /Forward for Correction/);
  for (const office of ['business', 'admin'] as const) {
    assert.match(render({ office, action: 'RETURN_FOR_CORRECTION', pending: false, disabled: true }), office === 'admin' ? /disabled.*Return to Business/ : /disabled.*Return Request/);
    assert.match(render({ office, action: 'RETURN_FOR_CORRECTION', pending: true }), /disabled.*Returning/);
  }
});
