import { Page } from 'playwright-core';
import { Platform, SelectorHealthStatus } from '../types';

export interface PlatformSelectorConfig {
  inputSelectors: string[];
  incomingBubbleSelectors: string[];
  outgoingBubbleSelectors: string[];
  chatContainerSelectors: string[];
}

export const PLATFORM_SELECTORS: Record<'instagram' | 'whatsapp' | 'generic', PlatformSelectorConfig> = {
  instagram: {
    inputSelectors: [
      'div[role="textbox"][contenteditable="true"]',
      'div[aria-label="Message"]',
      'textarea[placeholder="Message..."]',
      'footer textarea',
      'div[contenteditable="true"]',
    ],
    incomingBubbleSelectors: [
      'div[role="main"] div[role="row"]:not(:has(.x1heor9g)):not(:has([data-testid="outgoing-message"]))',
      'div[role="listitem"]:not(:has(.x1heor9g)) div[dir="auto"]',
      'div[role="main"] div[dir="auto"]',
    ],
    outgoingBubbleSelectors: [
      '[data-testid="outgoing-message"]',
      '.x1heor9g',
      'div[role="row"]:has(.x1heor9g)',
    ],
    chatContainerSelectors: [
      'div[role="main"]',
      'div[aria-label="Messages"]',
      'div[role="grid"]',
    ],
  },
  whatsapp: {
    inputSelectors: [
      'footer div[role="textbox"][contenteditable="true"]',
      'footer div[contenteditable="true"]',
      'div[contenteditable="true"][data-lexical-editor="true"]',
      'div[title="Type a message"][contenteditable="true"]',
      'div[data-tab="10"][contenteditable="true"]',
      'div[contenteditable="true"]',
    ],
    incomingBubbleSelectors: [
      '.message-in',
      'div[data-testid="msg-container"]:has(.message-in)',
      'div[class*="message-in"]',
    ],
    outgoingBubbleSelectors: [
      '.message-out',
      'div[data-testid="msg-container"]:has(.message-out)',
      'div[class*="message-out"]',
    ],
    chatContainerSelectors: [
      '#main',
      'div[data-testid="conversation-panel-messages"]',
      'div[role="region"]',
    ],
  },
  generic: {
    inputSelectors: [
      'div[contenteditable="true"]',
      'textarea',
      'input[type="text"]',
    ],
    incomingBubbleSelectors: [
      '.message-in',
      '.incoming',
      '[data-sender="them"]',
    ],
    outgoingBubbleSelectors: [
      '.message-out',
      '.outgoing',
      '[data-sender="me"]',
    ],
    chatContainerSelectors: [
      'main',
      '.chat-container',
      '#chat',
    ],
  },
};

/**
 * Verifies DOM health for platform selectors on the active page.
 */
export async function verifySelectorsOnPage(
  page: Page,
  platform: Platform
): Promise<SelectorHealthStatus> {
  const config =
    platform === 'instagram'
      ? PLATFORM_SELECTORS.instagram
      : platform === 'whatsapp'
      ? PLATFORM_SELECTORS.whatsapp
      : PLATFORM_SELECTORS.generic;

  const result = await page.evaluate((cfg) => {
    let activeInputSelector: string | undefined;
    let inputFound = false;

    for (const sel of cfg.inputSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        inputFound = true;
        activeInputSelector = sel;
        break;
      }
    }

    let bubblesFound = false;
    for (const sel of cfg.incomingBubbleSelectors) {
      const els = document.querySelectorAll(sel);
      if (els && els.length > 0) {
        bubblesFound = true;
        break;
      }
    }

    return {
      inputFound,
      bubblesFound,
      activeSelector: activeInputSelector,
    };
  }, config);

  const missing: string[] = [];
  if (!result.inputFound) missing.push('input');
  if (!result.bubblesFound) missing.push('incoming_bubbles');

  return {
    healthy: result.inputFound,
    platform,
    missingLandmarks: missing,
    inputFound: result.inputFound,
    bubblesFound: result.bubblesFound,
    activeSelector: result.activeSelector,
    checkedAt: new Date().toISOString(),
  };
}
