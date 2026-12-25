import type { Request, Response } from "express";
import * as CharacterService from "../../service/character/CharacterService";

/** 全角色的立繪與頭像網址 */
export async function getCharacterImages(_req: Request, res: Response): Promise<void> {
  res.json(await CharacterService.getCharacterImages());
}
