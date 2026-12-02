import { GoogleGenAI, Type } from '@google/genai';
import {
  localAdjustDailySchedule,
  localGenerateDailySchedule,
  localParseNaturalLanguageTask,
  localSuggestTaskPriorities,
} from './localAi.ts';

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({ apiKey });
}

export interface ParsedTaskResult {
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: 'work' | 'personal' | 'health' | 'learning' | 'finance' | 'general';
  dueDate: string | null;
  scheduledDate: string | null;
  scheduledStart: string | null;
  durationMinutes: number;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
}

export async function parseNaturalLanguageTask(
  input: string,
  todayDate: string,
  language: 'en' | 'ar'
): Promise<ParsedTaskResult> {
  const ai = getAiClient();
  if (!ai) {
    return localParseNaturalLanguageTask(input, todayDate);
  }

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Today's date is ${todayDate}. User language preference: ${language}.
Parse this task description into structured JSON:
"${input}"`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING, nullable: true },
          priority: { type: Type.STRING, enum: ['low', 'medium', 'high', 'urgent'] },
          category: {
            type: Type.STRING,
            enum: ['work', 'personal', 'health', 'learning', 'finance', 'general'],
          },
          dueDate: { type: Type.STRING, nullable: true },
          scheduledDate: { type: Type.STRING, nullable: true },
          scheduledStart: { type: Type.STRING, nullable: true },
          durationMinutes: { type: Type.INTEGER },
          recurrence: { type: Type.STRING, enum: ['none', 'daily', 'weekly', 'monthly'] },
        },
        required: ['title', 'priority', 'category', 'durationMinutes', 'recurrence'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : input,
    description: typeof parsed.description === 'string' ? parsed.description : null,
    priority: ['low', 'medium', 'high', 'urgent'].includes(parsed.priority)
      ? parsed.priority
      : 'medium',
    category: ['work', 'personal', 'health', 'learning', 'finance', 'general'].includes(
      parsed.category
    )
      ? parsed.category
      : 'general',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(parsed.dueDate || '') ? parsed.dueDate : todayDate,
    scheduledDate: /^\d{4}-\d{2}-\d{2}$/.test(parsed.scheduledDate || '')
      ? parsed.scheduledDate
      : null,
    scheduledStart: /^\d{2}:\d{2}$/.test(parsed.scheduledStart || '')
      ? parsed.scheduledStart
      : null,
    durationMinutes:
      typeof parsed.durationMinutes === 'number'
        ? Math.min(480, Math.max(5, Math.round(parsed.durationMinutes)))
        : 30,
    recurrence: ['none', 'daily', 'weekly', 'monthly'].includes(parsed.recurrence)
      ? parsed.recurrence
      : 'none',
  };
}

export async function suggestTaskPriorities(
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    dueDate: string | null;
    durationMinutes: number;
    category: string;
    goalTitle: string | null;
  }>,
  goals: Array<{
    id: string;
    title: string;
    timeframe: string;
    currentValue: number;
    targetValue: number;
  }>,
  todayDate: string,
  language: 'en' | 'ar'
) {
  const ai = getAiClient();
  if (!ai) {
    return localSuggestTaskPriorities(tasks, todayDate, language);
  }

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Today is ${todayDate}. Respond in ${language === 'ar' ? 'Arabic' : 'English'}.
Analyze these pending tasks and active goals, and recommend top priority ordering and priority levels:
Tasks: ${JSON.stringify(tasks)}
Goals: ${JSON.stringify(goals)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                title: { type: Type.STRING },
                suggestedPriority: {
                  type: Type.STRING,
                  enum: ['low', 'medium', 'high', 'urgent'],
                },
                reason: { type: Type.STRING },
              },
              required: ['taskId', 'title', 'suggestedPriority', 'reason'],
            },
          },
        },
        required: ['summary', 'recommendations'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{"summary":"","recommendations":[]}');
  return { ...parsed, source: 'gemini' as const };
}

export async function generateDailySchedule(params: {
  date: string;
  workdayStart: string;
  workdayEnd: string;
  planningStyle: 'deep_work' | 'balanced' | 'sprint';
  preferredBreakMinutes: number;
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    durationMinutes: number;
    dueDate: string | null;
    category: string;
  }>;
  existingBlocks: Array<{
    title: string;
    startTime: string;
    endTime: string;
    blockType: string;
  }>;
  habits: Array<{ name: string }>;
  language: 'en' | 'ar';
}) {
  const ai = getAiClient();
  if (!ai) {
    return localGenerateDailySchedule(params);
  }

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Create an hourly timeblocked schedule for ${params.date} between ${params.workdayStart} and ${params.workdayEnd}.
Planning style: ${params.planningStyle}. Preferred break: ${params.preferredBreakMinutes} minutes.
Language: ${params.language === 'ar' ? 'Arabic' : 'English'}.
Use HH:MM 24-hour times. Keep existing fixed events if needed and slot pending tasks + habits.
Pending tasks: ${JSON.stringify(params.tasks)}
Existing blocks: ${JSON.stringify(params.existingBlocks)}
Habits: ${JSON.stringify(params.habits)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING, nullable: true },
                title: { type: Type.STRING },
                blockType: { type: Type.STRING, enum: ['task', 'event', 'break', 'focus'] },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                notes: { type: Type.STRING, nullable: true },
              },
              required: ['title', 'blockType', 'startTime', 'endTime'],
            },
          },
        },
        required: ['summary', 'blocks'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{"summary":"","blocks":[]}');
  return { ...parsed, source: 'gemini' as const };
}

export async function adjustDailySchedule(params: {
  date: string;
  instruction: string;
  workdayStart: string;
  workdayEnd: string;
  currentBlocks: Array<{
    id: string;
    taskId: string | null;
    title: string;
    blockType: string;
    startTime: string;
    endTime: string;
    isCompleted: boolean;
  }>;
  language: 'en' | 'ar';
}) {
  const ai = getAiClient();
  if (!ai) {
    return localAdjustDailySchedule(params);
  }

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Adjust the pending schedule blocks for ${params.date} (workday ${params.workdayStart}-${params.workdayEnd}) according to the user's instruction.
Language: ${params.language === 'ar' ? 'Arabic' : 'English'}.
Instruction: "${params.instruction}"
Current blocks: ${JSON.stringify(params.currentBlocks)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING, nullable: true },
                title: { type: Type.STRING },
                blockType: { type: Type.STRING, enum: ['task', 'event', 'break', 'focus'] },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                notes: { type: Type.STRING, nullable: true },
              },
              required: ['title', 'blockType', 'startTime', 'endTime'],
            },
          },
        },
        required: ['summary', 'blocks'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{"summary":"","blocks":[]}');
  return { ...parsed, source: 'gemini' as const };
}
