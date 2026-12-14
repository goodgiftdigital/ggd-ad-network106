import { describe, expect, it } from 'vitest';
import { getFirebaseEnvironmentInfo } from '@/lib/firebase';
import {
  sanitizeFirebaseId,
  sanitizeMessagesForFirestore,
} from '@/services/firebaseMediaService';
import { VIXORA_AGENT_TOOLS } from '@/vixora/services/vixoraAgentTools';

describe('firebaseMediaService', () => {
  it('exposes the provisioned Firebase project and storage bucket configuration', () => {
    const info = getFirebaseEnvironmentInfo();
    expect(info.isConfigured).toBe(true);
    expect(info.projectId).toBe('gen-lang-client-0716279602');
    expect(info.storageBucket).toBe('gen-lang-client-0716279602.firebasestorage.app');
    expect(info.firestoreDatabaseId).toBeTruthy();
  });

  it('sanitizes arbitrary IDs into safe Firestore document IDs', () => {
    expect(sanitizeFirebaseId('  my jingle/123?abc! ')).toBe('my_jingle_123_abc_');
    expect(sanitizeFirebaseId('', 'jingle')).toMatch(/^jingle_\d+$/);
  });

  it('strips bulky data: and ephemeral blob: URLs while preserving HTTPS Firebase Storage URLs', () => {
    const rawMessages = [
      {
        id: '1',
        sender: 'ai',
        text: 'Generated jingle & banner',
        imageUrl: 'data:image/png;base64,AAAABBBB',
        bannerAdResult: {
          title: 'Ad',
          imageUrl: 'data:image/jpeg;base64,CCC',
        },
        voiceoverResult: {
          text: 'Voice',
          audioUrl: 'data:audio/wav;base64,DDD',
        },
        jingleResult: {
          id: 'j1',
          title: 'Shop Jingle',
          mixUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/mix.wav',
          vocalUrl: 'blob:https://example.com/123',
          instrumentalUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/inst.wav',
        },
      },
    ];

    const serialized = sanitizeMessagesForFirestore(rawMessages);
    const parsed = JSON.parse(serialized);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].imageUrl).toBeUndefined();
    expect(parsed[0].bannerAdResult.imageUrl).toBe('');
    expect(parsed[0].voiceoverResult.audioUrl).toBe('');
    expect(parsed[0].jingleResult.mixUrl).toBe(
      'https://firebasestorage.googleapis.com/v0/b/test/o/mix.wav'
    );
    expect(parsed[0].jingleResult.vocalUrl).toBeUndefined();
    expect(parsed[0].jingleResult.instrumentalUrl).toBe(
      'https://firebasestorage.googleapis.com/v0/b/test/o/inst.wav'
    );
  });

  it('keeps supported media-library tools and excludes retired generation tools', () => {
    const toolNames = VIXORA_AGENT_TOOLS.map((t) => t.name);
    expect(toolNames).not.toContain('generateBrandJingle');
    expect(toolNames).toContain('findOrCreateBackgroundMusic');
    expect(toolNames).toContain('manageFirebaseAiStorage');
    expect(toolNames).not.toContain('createVideoInChat');
    expect(toolNames).not.toContain('configureAndCreateAutopilotVideo');
    expect(toolNames).not.toContain('generateVoiceoverAudio');
  });
});
