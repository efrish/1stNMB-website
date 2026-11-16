import { test, describe } from 'node:test';
import assert from 'node:assert';
import { parseAdminInquiriesResponse } from '../src/pages/AdminContactDeliveries.logic.js';

describe('parseAdminInquiriesResponse', () => {
  test('successfully parses a valid real fixture', () => {
    const validData = {
      items: [
        {
          reference: "REF-12345",
          topic: "financing",
          createdAt: "2023-10-15T12:00:00Z",
          borrowerEmailStatus: "sent",
          borrowerEmailAttempts: 1,
          notificationEmailStatus: "sent",
          notificationEmailAttempts: 1,
          crmStatus: "pending",
          crmAttempts: 0,
          crmError: null,
        }
      ]
    };

    const parsed = parseAdminInquiriesResponse(validData);
    assert.strictEqual(parsed.success, true);
    if (parsed.success) {
      assert.strictEqual(parsed.data.items[0].reference, "REF-12345");
      assert.strictEqual(parsed.data.items[0].topic, "financing");
    }
  });

  test('fails when topic is missing', () => {
    const missingTopic = {
      items: [
        {
          reference: "REF-12345",
          // topic missing
          createdAt: "2023-10-15T12:00:00Z",
          borrowerEmailStatus: "sent",
          borrowerEmailAttempts: 1,
          notificationEmailStatus: "sent",
          notificationEmailAttempts: 1,
          crmStatus: "pending",
          crmAttempts: 0,
        }
      ]
    };

    const parsed = parseAdminInquiriesResponse(missingTopic);
    assert.strictEqual(parsed.success, false);
  });

  test('fails when items array contains invalid null item', () => {
    const invalidItems = {
      items: [null]
    };

    const parsed = parseAdminInquiriesResponse(invalidItems);
    assert.strictEqual(parsed.success, false);
  });

  test('fails when items is not an array', () => {
    const notArray = {
      items: "not an array"
    };

    const parsed = parseAdminInquiriesResponse(notArray);
    assert.strictEqual(parsed.success, false);
  });
});