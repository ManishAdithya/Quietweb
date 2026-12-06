import type { Category } from './types';

export interface CategoryInfo {
  label: string;
  short: string;
  color: string;
  description: string;
  tracker: boolean;
}

export const CATEGORY_INFO: Record<Category, CategoryInfo> = {
  advertising: {
    label: 'Advertising',
    short: 'Ads',
    color: '#ff5a4d',
    tracker: true,
    description:
      'Ad networks and exchanges. They commonly build interest profiles across sites to target and measure ads.',
  },
  analytics: {
    label: 'Analytics',
    short: 'Analytics',
    color: '#f2b544',
    tracker: true,
    description:
      'Measurement and behaviour analytics. Often used for site improvement, but third-party analytics can link your visits across sites.',
  },
  social: {
    label: 'Social media',
    short: 'Social',
    color: '#4d7cff',
    tracker: true,
    description:
      'Social network widgets, pixels and share buttons. They can tell the network which pages you visit, even if you never click them.',
  },
  fingerprinting: {
    label: 'Fingerprinting',
    short: 'Fingerprint',
    color: '#c45cff',
    tracker: true,
    description:
      'Services the dataset lists as using device fingerprinting — identifying a browser from its characteristics rather than cookies.',
  },
  cryptomining: {
    label: 'Cryptomining',
    short: 'Mining',
    color: '#ff7a00',
    tracker: true,
    description: 'Scripts listed as running cryptocurrency mining in the browser, using your device resources.',
  },
  cdn: {
    label: 'Content delivery',
    short: 'CDN',
    color: '#7cc7d6',
    tracker: false,
    description: 'Content delivery networks serving scripts, fonts, images and styles. Normal infrastructure, not penalised.',
  },
  payment: {
    label: 'Payments',
    short: 'Payments',
    color: '#c8f169',
    tracker: false,
    description: 'Payment processors. Usually required for checkout; not penalised for being third-party.',
  },
  auth: {
    label: 'Authentication',
    short: 'Auth',
    color: '#9fd356',
    tracker: false,
    description: 'Sign-in and identity providers. Needed for login flows; not penalised for being third-party.',
  },
  api: {
    label: 'External APIs',
    short: 'API',
    color: '#b9b6ae',
    tracker: false,
    description: 'Functional third-party APIs such as maps, search, captchas, consent tools or error reporting.',
  },
  content: {
    label: 'Embedded content',
    short: 'Content',
    color: '#5eead4',
    tracker: false,
    description:
      'Embedded media and content (video players, documents). The dataset lists these as content providers rather than trackers.',
  },
  first_party: {
    label: 'First party',
    short: '1st party',
    color: '#f5f3ee',
    tracker: false,
    description: 'Requests to the website you are visiting (same registrable domain).',
  },
  unknown: {
    label: 'Unclassified',
    short: 'Unknown',
    color: '#6b6862',
    tracker: false,
    description:
      'Third-party services not found in the bundled datasets. Unknown does not mean harmful — there is simply no classification evidence.',
  },
};

export const CATEGORY_ORDER: Category[] = [
  'advertising',
  'analytics',
  'social',
  'fingerprinting',
  'cryptomining',
  'unknown',
  'api',
  'content',
  'cdn',
  'payment',
  'auth',
  'first_party',
];

/** Non-tracking third-party categories that are never penalised as exposure. */
export const ESSENTIAL_CATEGORIES: ReadonlySet<Category> = new Set(['cdn', 'payment', 'auth']);
