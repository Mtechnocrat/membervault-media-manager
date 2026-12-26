import fs from 'fs';
import path from 'path';

/**
 * Converts SRT subtitle text into WebVTT format so HTML5 <track> can display it offline.
 */
export function srtToVtt(srtContent: string): string {
  const normalized = srtContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const converted = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );

  if (converted.trimStart().startsWith('WEBVTT')) {
    return converted;
  }
  return `WEBVTT\n\n${converted.trim()}\n`;
}

export async function readSubtitleAsVtt(filePath: string): Promise<string> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.srt') {
    return srtToVtt(content);
  }
  if (content.replace(/^\uFEFF/, '').trimStart().startsWith('WEBVTT')) {
    return content.replace(/^\uFEFF/, '');
  }
  return `WEBVTT\n\n${content.trim()}\n`;
}
