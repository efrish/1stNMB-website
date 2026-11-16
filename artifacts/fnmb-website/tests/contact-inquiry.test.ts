import { test, describe, mock, beforeEach } from 'node:test';
import assert from 'node:assert';
import { processContactSubmission, IdempotencyStore } from '../src/pages/Contact.logic.js';
import { type ContactFormData } from '../src/pages/Contact.schema.js';

const mockValues: ContactFormData = {
  name: "Test User",
  email: "test@example.com",
  phone: "1234567890",
  preferredContactMethod: "email",
  topic: "general",
  message: "Test message here for contact",
  consent: true,
  website: ""
};

// WebCrypto mock
const mockCryptoSubtle = {
  digest: async (algo: string, data: Uint8Array) => {
    return new Uint8Array(32).buffer; // Fake static hash for testing unless overridden
  }
};

describe('processContactSubmission', () => {
  let memoryStoreData: any = null;
  const store: IdempotencyStore = {
    get: () => memoryStoreData,
    set: (val) => { memoryStoreData = val; },
    clear: () => { memoryStoreData = null; }
  };
  
  let idCounter = 0;
  const generateId = () => `mock-id-${++idCounter}`;

  beforeEach(() => {
    memoryStoreData = null;
    idCounter = 0;
  });

  test('handles successful submission and clears idempotency key', async () => {
    const fetchFn = mock.fn(async () => ({
      ok: true,
      json: async () => ({ reference: "REF-123", replayed: false })
    })) as any;
    
    const result = await processContactSubmission(
      mockValues, false, fetchFn, () => ({ utm_source: "test" }), store, mockCryptoSubtle, generateId
    );
    
    assert.deepStrictEqual(result, { type: "success", reference: "REF-123", replayed: false });
    assert.strictEqual(fetchFn.mock.calls.length, 1);
    
    // Key should be removed after confirmed success
    assert.strictEqual(store.get(), null);
  });

  test('does not block submission if getAttribution throws', async () => {
    const fetchFn = mock.fn(async () => ({
      ok: true,
      json: async () => ({ reference: "REF-456", replayed: false })
    })) as any;
    
    const throwingAttribution = () => { throw new Error("Storage blocked"); };

    const result = await processContactSubmission(
      mockValues, false, fetchFn, throwingAttribution, store, mockCryptoSubtle, generateId
    );
    
    assert.deepStrictEqual(result, { type: "success", reference: "REF-456", replayed: false });
    assert.strictEqual(fetchFn.mock.calls.length, 1);
    
    // Check that the request body had undefined attribution
    const callBody = JSON.parse(fetchFn.mock.calls[0].arguments[1].body);
    assert.strictEqual(callBody.attribution, undefined);
  });

  test('silently drops honeypot submissions', async () => {
    const fetchFn = mock.fn() as any;
    const result = await processContactSubmission(
      { ...mockValues, website: "http://bot.com" }, false, fetchFn, () => ({}), store, mockCryptoSubtle, generateId
    );
    
    assert.deepStrictEqual(result, { type: "honeypot" });
    assert.strictEqual(fetchFn.mock.calls.length, 0);
  });

  test('reuses idempotency key on unknown network failure for same payload', async () => {
    const fetchFn = mock.fn(async () => ({ ok: false, status: 500 })) as any;
    
    await processContactSubmission(mockValues, false, fetchFn, () => ({}), store, mockCryptoSubtle, generateId);
    const key1 = store.get()?.key;
    assert.ok(key1);
    assert.strictEqual(store.get()?.status, 'unknown');
    
    await processContactSubmission(mockValues, false, fetchFn, () => ({}), store, mockCryptoSubtle, generateId);
    const key2 = store.get()?.key;
    
    assert.strictEqual(key1, key2);
  });

  test('blocks payload change when network outcome is unknown', async () => {
    const fetchFn = mock.fn(async () => ({ ok: false, status: 500 })) as any;
    
    const dynamicCryptoSubtle = {
      digest: async (algo: string, data: Uint8Array) => {
        return data.buffer; 
      }
    };
    
    await processContactSubmission(mockValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    const key1 = store.get()?.key;
    
    const newValues = { ...mockValues, message: "Different message" };
    const result = await processContactSubmission(newValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    
    assert.strictEqual(result?.type, 'error');
    assert.match(result.message, /pending submission with different details/);
    
    const key2 = store.get()?.key;
    assert.strictEqual(key1, key2); // key should not rotate
  });

  test('allows payload change and key rotation when outcome is failed_safe (400)', async () => {
    const fetchFn = mock.fn(async () => ({ ok: false, status: 400 })) as any;
    
    const dynamicCryptoSubtle = {
      digest: async (algo: string, data: Uint8Array) => {
        return data.buffer; 
      }
    };
    
    await processContactSubmission(mockValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    assert.strictEqual(store.get()?.status, 'failed_safe');
    const key1 = store.get()?.key;
    
    const newValues = { ...mockValues, message: "Different message" };
    await processContactSubmission(newValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    
    const key2 = store.get()?.key;
    assert.notStrictEqual(key1, key2); // Key SHOULD rotate
  });
  
  test('handles 409 conflict and prevents rotation (noauto rotate)', async () => {
    const fetchFn = mock.fn(async () => ({ ok: false, status: 409 })) as any;
    
    const dynamicCryptoSubtle = {
      digest: async (algo: string, data: Uint8Array) => {
        return data.buffer; 
      }
    };
    
    const result = await processContactSubmission(mockValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    assert.deepStrictEqual(result, { 
      type: "conflict", 
      message: "This request conflicts with a recently submitted inquiry that had different details. If you intended to change details, please start a new application."
    });
    
    assert.strictEqual(store.get()?.status, 'unknown'); // Treated as unknown
    
    // Changing payload now should be blocked
    const newValues = { ...mockValues, message: "Different message" };
    const nextResult = await processContactSubmission(newValues, false, fetchFn, () => ({}), store, dynamicCryptoSubtle, generateId);
    
    assert.strictEqual(nextResult?.type, 'error');
    assert.match(nextResult.message, /pending submission with different details/);
  });
});