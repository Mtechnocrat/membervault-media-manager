import fs from 'fs';
import path from 'path';

export class Logger {
  private logFilePath: string;

  constructor(logsDir: string) {
    fs.mkdirSync(logsDir, { recursive: true });
    this.logFilePath = path.join(logsDir, 'membervault.log');
  }

  public getLogPath(): string {
    return this.logFilePath;
  }

  public info(message: string): void {
    this.write('INFO', message);
  }

  public warn(message: string): void {
    this.write('WARN', message);
  }

  public error(message: string): void {
    this.write('ERROR', message);
  }

  private write(level: string, message: string): void {
    const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
    try {
      fs.appendFileSync(this.logFilePath, line, 'utf-8');
    } catch {
      // Never crash the app due to logging errors.
    }
  }
}
