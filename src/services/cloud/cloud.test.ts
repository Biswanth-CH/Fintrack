import { describe, expect, it } from 'vitest';
import { googleErrorMessage } from './googleAuth';
import { readAuthRedirect, RECOVERY_LINK_INVALID_MESSAGE, validateCredentials } from './authService';
import { CloudError, isRetryable, toCloudError } from './cloudErrors';

describe('CloudError mapping', () => {
  it('classifies Postgres / PostgREST errors', () => {
    expect(toCloudError({ message: 'Failed to fetch' }).kind).toBe('network');
    expect(toCloudError({ code: '23505', message: 'dup' }).kind).toBe('conflict');
    expect(toCloudError({ code: '42501', message: 'new row violates row-level security policy' }).kind).toBe('permission');
    expect(toCloudError({ status: 401, message: 'JWT expired' }).kind).toBe('auth');
    expect(toCloudError({ code: '23514', message: 'check' }).kind).toBe('validation');
  });

  it('only network/unknown failures are retried by the sync queue', () => {
    expect(isRetryable(new CloudError('x', 'network'))).toBe(true);
    expect(isRetryable(new CloudError('x', 'permission'))).toBe(false);
    expect(isRetryable(new CloudError('x', 'validation'))).toBe(false);
  });
});

describe('auth helpers (reused from GymTrack)', () => {
  it('validates credentials', () => {
    expect(validateCredentials('bad', 'longenough')).toMatch(/valid email/);
    expect(validateCredentials('a@b.co', 'short')).toMatch(/at least 8/);
    expect(validateCredentials('a@b.co', 'longenough')).toBeNull();
  });

  it('parses password-recovery redirects', () => {
    expect(readAuthRedirect('https://app.test/?token_hash=abc&type=recovery#/').recoveryTokenHash).toBe('abc');
    expect(readAuthRedirect('https://app.test/?code=xyz#/').hasAuthCode).toBe(true);
    expect(readAuthRedirect('https://app.test/#error=access_denied&error_code=otp_expired').errorMessage).toBe(RECOVERY_LINK_INVALID_MESSAGE);
    expect(readAuthRedirect('https://app.test/#/transactions')).toEqual({ hasAuthCode: false, recoveryTokenHash: null, isRecoveryLink: false, errorMessage: null });
  });
});

describe('Google sign-in messages', () => {
  it('explains each refusal, and says when nothing changed', () => {
    expect(googleErrorMessage('identity_already_exists', null, 'link')).toMatch(/another FinTrack account/);
    expect(googleErrorMessage('access_denied', 'The user denied', 'link')).toMatch(/was not connected/);
    expect(googleErrorMessage('access_denied', null, 'sign-in')).toMatch(/cancelled/);
    expect(googleErrorMessage('manual_linking_disabled', null, 'link')).toMatch(/not switched on/);
    expect(googleErrorMessage(null, 'Unsupported provider: provider is not enabled', 'sign-in')).toMatch(/not switched on/);
    expect(googleErrorMessage('flow_state_expired', null, 'sign-in')).toMatch(/took too long/);
    expect(googleErrorMessage('unexpected_failure', 'Database error', 'sign-in')).toMatch(/did not work/);
  });

  it('reads a failed Google return as Google, not as an expired email link', () => {
    const href = 'https://app.test/?error=access_denied&error_description=The+user+denied+access#/';
    expect(readAuthRedirect(href, 'sign-in').errorMessage).toMatch(/Google sign-in was cancelled/);
    expect(readAuthRedirect('https://app.test/?error=server_error&error_code=identity_already_exists', 'link').errorMessage).toMatch(/belongs to another/);
    expect(readAuthRedirect('https://app.test/?code=abc#/', 'link')).toMatchObject({ hasAuthCode: true, errorMessage: null });
  });
});
