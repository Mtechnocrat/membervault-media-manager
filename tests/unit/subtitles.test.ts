import { describe, expect, it } from 'vitest';
import { srtToVtt } from '@main/utils/subtitles';

describe('Subtitle conversion', () => {
  it('converts SRT timestamps to WebVTT format', () => {
    const srt = `1\r\n00:00:01,500 --> 00:00:04,250\r\nHello MemberVault\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,000\r\nSecond line\r\n`;
    const vtt = srtToVtt(srt);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:01.500 --> 00:00:04.250');
    expect(vtt).toContain('00:00:05.000 --> 00:00:07.000');
    expect(vtt).toContain('Hello MemberVault');
  });
});
