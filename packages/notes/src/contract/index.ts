import { contract } from '@2nm-studio/better-billing/core'
import { z } from 'zod'

const notesApi = contract('notes', 1)

export const addNote = notesApi.command('add', {
  input: z.object({ style: z.enum(['plain', 'shout']), text: z.string().trim().min(1).max(60) }),
  output: z.string(),
})
export const listNotes = notesApi.query('list', {
  input: z.object({}),
  output: z.array(z.string()),
})
export const NoteAddedData = z.object({ text: z.string() })
export const NoteAdded = notesApi.event('NoteAdded', {
  data: NoteAddedData,
  type: 'playground.note.added',
  version: 1,
})
export const noteStyle = notesApi.slot('style', {
  apply: { input: z.string(), output: z.string() },
})

export const notesContract = notesApi.define([addNote, listNotes, NoteAdded, noteStyle])
