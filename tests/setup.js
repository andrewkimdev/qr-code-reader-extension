/**
 * Test setup — Chrome API mocks and global test helpers.
 */

// Mock chrome.runtime
const storageData = {};

const chromeMock = {
  runtime: {
    sendMessage: async (message) => {
      // Mock responses based on action
      if (message.action === 'get-settings') {
        return {
          autoScan: true,
          safeBrowsingApiKey: '',
          maxImagesPerScan: 20,
          historyLimit: 50,
          ...storageData,
        };
      }
      if (message.action === 'check-url') {
        return { level: 'unknown', warnings: [], threats: [], noApiKey: true };
      }
      if (message.action === 'fetch-image') {
        return { error: 'Not available in test environment' };
      }
      if (message.action === 'save-history') {
        return { ok: true, id: 'test-id' };
      }
      if (message.action === 'get-history') {
        return { history: storageData.history || [] };
      }
      return {};
    },
    getURL: (path) => `chrome-extension://test-id/${path}`,
    onMessage: {
      addListener: () => {},
      removeListener: () => {},
    },
    onInstalled: {
      addListener: () => {},
    },
    id: 'test-extension-id',
  },
  storage: {
    local: {
      get: async (keys) => {
        if (typeof keys === 'string') {
          return { [keys]: storageData[keys] };
        }
        if (Array.isArray(keys)) {
          const result = {};
          for (const key of keys) {
            if (key in storageData) result[key] = storageData[key];
          }
          return result;
        }
        return { ...storageData };
      },
      set: async (data) => {
        Object.assign(storageData, data);
      },
    },
  },
  tabs: {
    query: async () => [{ id: 1, url: 'https://example.com' }],
    sendMessage: async () => ({}),
    create: async () => ({}),
  },
  action: {
    setBadgeText: async () => {},
    setBadgeBackgroundColor: async () => {},
  },
  contextMenus: {
    create: () => {},
    onClicked: { addListener: () => {} },
  },
  commands: {
    onCommand: { addListener: () => {} },
  },
};

// Expose chrome mock globally
globalThis.chrome = chromeMock;

// Helper to reset storage between tests
globalThis.__resetTestStorage = () => {
  for (const key of Object.keys(storageData)) {
    delete storageData[key];
  }
};

// Helper to set test storage
globalThis.__setTestStorage = (data) => {
  Object.assign(storageData, data);
};
