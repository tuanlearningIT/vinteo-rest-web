// Common interface shared by every MCU vendor (Vinteo, Pexip, ...).

export interface McuCapabilities {
  cellAssignment: boolean;
  personalLayout: boolean;
  moveParticipant: boolean;
  recording: boolean;
  webcast: boolean;
  screenMessage: boolean;
  lecturerMode: boolean;
  webhooks: boolean;
}

export const DEFAULT_CAPABILITIES: Readonly<McuCapabilities> = Object.freeze({
  cellAssignment: false,
  personalLayout: false,
  moveParticipant: false,
  recording: false,
  webcast: false,
  screenMessage: false,
  lecturerMode: false,
  webhooks: false,
});

export class McuAdapter {
  get vendor(): string { throw notImpl('vendor'); }
  get capabilities(): Readonly<McuCapabilities> { return DEFAULT_CAPABILITIES; }

  async getVersion(): Promise<any> { throw notImpl('getVersion'); }
  async listConferences(_opts: any = {}): Promise<{ items: any[]; total: number }> { throw notImpl('listConferences'); }
  async getConference(_id: string): Promise<any> { throw notImpl('getConference'); }
  async createConference(_spec: any): Promise<any> { throw notImpl('createConference'); }
  async updateConference(_id: string, _patch: any): Promise<any> { throw notImpl('updateConference'); }
  async deleteConference(_id: string): Promise<void> { throw notImpl('deleteConference'); }
  async startConference(_id: string): Promise<void> { throw notImpl('startConference'); }
  async stopConference(_id: string): Promise<void> { throw notImpl('stopConference'); }

  async listParticipants(_confId: string, _opts: any = {}): Promise<{ items: any[]; total: number }> { throw notImpl('listParticipants'); }
  async dialOut(_confId: string, _participantIds: string[]): Promise<void> { throw notImpl('dialOut'); }
  async dialAddress(_confId: string, _address: string, _opts: any = {}): Promise<void> { throw notImpl('dialAddress'); }
  async disconnect(_confId: string, _participantIds: string[]): Promise<void> { throw notImpl('disconnect'); }
  async setMic(_confId: string, _participantIds: string[], _enabled: boolean): Promise<void> { throw notImpl('setMic'); }
  async setCamera(_confId: string, _participantIds: string[], _enabled: boolean): Promise<void> { throw notImpl('setCamera'); }
  async setAudioOut(_confId: string, _participantIds: string[], _enabled: boolean): Promise<void> { throw notImpl('setAudioOut'); }
  async setVideoOut(_confId: string, _participantIds: string[], _enabled: boolean): Promise<void> { throw notImpl('setVideoOut'); }
  async moveParticipants(_toConfId: string, _moves: any[], _opts: any = {}): Promise<void> { throw notImpl('moveParticipants'); }

  async getLayout(_confId: string): Promise<any> { throw notImpl('getLayout'); }
  async setLayout(_confId: string, _layout: any): Promise<void> { throw notImpl('setLayout'); }
  async placeInCell(_confId: string, _cellIndex: number, _source: any, _opts: any = {}): Promise<any> { throw notImpl('placeInCell'); }
  async clearCell(_confId: string, _cellIndex: number): Promise<void> { throw notImpl('clearCell'); }
  async getPersonalLayout(_confId: string, _participantId: string): Promise<any> { throw notImpl('getPersonalLayout'); }
  async setPersonalLayout(_confId: string, _participantId: string, _layout: any): Promise<void> { throw notImpl('setPersonalLayout'); }
  async setLecturer(_confId: string, _participantId: string, _on = true): Promise<void> { throw notImpl('setLecturer'); }
  async setParticipantRole(_confId: string, _participantIds: string[], _role: 'chair' | 'participant'): Promise<void> { throw notImpl('setParticipantRole'); }
  async setLecturerMode(_confId: string, _on: boolean): Promise<void> { throw notImpl('setLecturerMode'); }

  async setRecording(_confId: string, _on: boolean): Promise<void> { throw notImpl('setRecording'); }
  async setWebcast(_confId: string, _on: boolean): Promise<void> { throw notImpl('setWebcast'); }
  async sendScreenMessage(_confId: string, _text: string, _opts: any = {}): Promise<void> { throw notImpl('sendScreenMessage'); }
}

function notImpl(name: string): Error {
  return new Error(`McuAdapter.${name}() not implemented by this vendor`);
}
