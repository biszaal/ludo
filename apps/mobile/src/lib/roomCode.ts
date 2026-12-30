/** What the room code boxes accept. Pure, so it is tested in Node (__tests__/roomCode.test.ts). */

export const CODE_LENGTH = 4;

/** Whatever was typed or pasted, as a code: capitals and digits, four at most. */
export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

/** Codes are four characters; three is let through because the join call has always
 *  tolerated it, and turning one away here would be a new rule. */
export const canJoin = (code: string) => code.length >= 3;
