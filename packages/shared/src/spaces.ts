export type SpacePrivacy = 'public' | 'private' | 'unlisted';
export type SpaceRoomKind = 'conversation' | 'meeting' | 'planning' | 'information';
export type SpaceItemKind = 'activity' | 'event' | 'competition';
export type SpaceItemStatus = 'planned' | 'open' | 'full' | 'active' | 'finished' | 'cancelled';
export type Space = {
  id:string; name:string; description:string; privacy:SpacePrivacy; icon:string|null; banner:string|null;
  ownerId:string; createdAt:string; memberCount:number; member:boolean; favorite:boolean; rules:string;
  gameTag:string; category:string; welcome:string; visual:Record<string,string>; linkedServer:boolean;
};
export type SpaceRoom = { id:string; name:string; description:string; kind:SpaceRoomKind; position:number; isPrivate:boolean; categoryId?:string|null; topic?:string };
export type SpaceItem = {
  id:string; spaceId:string; kind:SpaceItemKind; title:string; description:string; game:string; image:string;
  creatorId:string; creatorName:string; startsAt:string; durationMinutes:number; capacity:number;
  requirements:string; status:SpaceItemStatus; createdAt:string; participantCount:number;
  participation:'confirmed'|'waiting'|null; reminderMinutes:number|null;
};
export type SpaceResult = { id:string; itemId:string; userId:string; displayName:string; points:number; evidence:string; recordedBy:string; createdAt:string };
export type SpaceHistory = { id:string; action:string; actorName:string; createdAt:string; detail:string };
export type SpaceInvitation = { id:string; spaceId:string; spaceName:string; fromName:string; createdAt:string; code:string };
export type SpacePage = { items:Space[]; nextOffset:number|null };
export type SpaceHome = { joined:Space[]; discovery:SpacePage; invitations:SpaceInvitation[] };
export type SpaceDetails = { space:Space; rooms:SpaceRoom[]; items:SpaceItem[]; history:SpaceHistory[]; nextHistoryOffset:number|null };
