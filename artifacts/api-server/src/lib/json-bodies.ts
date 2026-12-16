import express, { type RequestHandler } from "express";

const smallJson = express.json();

/**
 * Reads normal JSON bodies (up to 100 kB) on every path except the ones
 * given. Those routes read their own larger bodies, after the sign-in check,
 * so nobody can make the server read 10 MB without being let in first.
 */
export function jsonBodies(ownParserPaths: string[]): RequestHandler {
  const skip = new Set(ownParserPaths);
  return (req, res, next) => (skip.has(req.path) ? next() : smallJson(req, res, next));
}
