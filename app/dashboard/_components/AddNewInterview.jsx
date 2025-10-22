"use client"

import React, { useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form"
import { chatSession } from '@/utils/GeminiAIModal'
import { LoaderCircle } from 'lucide-react'
import { db } from '@/utils/db'
import { MockInterview } from '@/utils/schema'
import { v4 as uuidv4 } from 'uuid'
import { useUser } from '@clerk/nextjs'
import moment from 'moment'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'

function AddNewInterview() {
    const [openDialog, setOpenDialog] = useState(false)
    const [loading, setLoading] = useState(false)

    const router = useRouter()
    const { user } = useUser()

    const form = useForm({
        defaultValues: {
            jobPosition: "",
            jobDesc: "",
            jobExperience: "",
        }
    })

    const onSubmit = async (data) => {
        setLoading(true)

        const { jobPosition, jobDesc, jobExperience } = data

    const InputPrompt = `You are an assistant that returns STRICT JSON only. Do not include markdown or code fences.
Return a JSON array of objects with keys exactly: "question" and "answer".
Example: [{"question":"...","answer":"..."}]
Generate ${process.env.NEXT_PUBLIC_INTERVIEW_QUESTION_COUNT} interview Q&A based on:
role: ${jobPosition}
description: ${jobDesc}
experienceYears: ${jobExperience}`

        const result = await chatSession.sendMessage(InputPrompt)
    const MockJsonResp = (result.response.text()).replace('```json', '').replace('```', '')

        // Safely parse AI response which may include extra text after the JSON
        const safeParseJson = (text) => {
            // Remove common code fences
            let t = text.replace(/```json/g, '').replace(/```/g, '').trim();

            // Try directly first
            try { return JSON.parse(t); } catch (e) { }

            // Find first JSON opening bracket { or [
            const startObj = t.indexOf('{');
            const startArr = t.indexOf('[');
            let start = -1;
            if (startObj === -1) start = startArr;
            else if (startArr === -1) start = startObj;
            else start = Math.min(startObj, startArr);
            if (start === -1) throw new Error('No JSON object found in AI response');

            const opening = t[start];
            const closing = opening === '{' ? '}' : ']';

            // Find matching closing bracket while respecting strings and escapes
            let inString = false;
            let escape = false;
            let depth = 0;
            let endIndex = -1;
            for (let i = start; i < t.length; i++) {
                const ch = t[i];
                if (escape) { escape = false; continue; }
                if (ch === '\\') { escape = true; continue; }
                if (ch === '"') { inString = !inString; continue; }
                if (!inString) {
                    if (ch === opening) depth++;
                    else if (ch === closing) {
                        depth--;
                        if (depth === 0) { endIndex = i; break; }
                    }
                }
            }
            if (endIndex === -1) throw new Error('Could not find end of JSON in AI response');

            let candidate = t.substring(start, endIndex + 1);

            // Sanitize string contents: escape newlines, carriage returns and tabs inside quoted strings
            let sanitized = '';
            inString = false;
            escape = false;
            for (let i = 0; i < candidate.length; i++) {
                const ch = candidate[i];
                if (escape) { sanitized += ch; escape = false; continue; }
                if (ch === '\\') { sanitized += ch; escape = true; continue; }
                if (ch === '"') { sanitized += ch; inString = !inString; continue; }
                if (inString) {
                    if (ch === '\n') sanitized += '\\n';
                    else if (ch === '\r') sanitized += '\\r';
                    else if (ch === '\t') sanitized += '\\t';
                    else if (ch >= '\u0000' && ch <= '\u001F') {
                        // drop other control characters
                    } else sanitized += ch;
                } else sanitized += ch;
            }

            try { return JSON.parse(sanitized); } catch(e) {}

            // Fallback: extract Q/A pairs with regex if JSON is malformed
            const extractQA = (raw) => {
                const cleaned = raw
                  .replace(/[\u2018\u2019]/g, "'")
                  .replace(/[\u201C\u201D]/g, '"');
                const items = [];
                // Pattern 1: JSON-like keys question/answer (even if messy)
                const re1 = /question"?\s*[:\-]\s*"([\s\S]*?)"[\s\S]*?answer"?\s*[:\-]\s*"([\s\S]*?)"/gi;
                let m;
                while ((m = re1.exec(cleaned)) !== null) {
                    const q = m[1].trim();
                    const a = m[2].trim();
                    if (q && a) items.push({ question: q, answer: a });
                }
                // Pattern 2: "Question: ... Answer: ..." blocks
                if (items.length === 0) {
                    const re2 = /Question\s*\d*\s*[:\-]\s*([\s\S]*?)\s*Answer\s*\d*\s*[:\-]\s*([\s\S]*?)(?=\n\s*Question|$)/gi;
                    let m2;
                    while ((m2 = re2.exec(cleaned)) !== null) {
                        const q = m2[1].trim().replace(/^["'`]|["'`]$/g, '');
                        const a = m2[2].trim().replace(/^["'`]|["'`]$/g, '');
                        if (q && a) items.push({ question: q, answer: a });
                    }
                }
                return items;
            }

            const extracted = extractQA(t);
            if (extracted.length > 0) return extracted;

            throw new Error('Unable to parse or extract Q&A from AI response');
        }

        try {
            const parsedResponse = safeParseJson(MockJsonResp)
            const normalizedJson = JSON.stringify(parsedResponse)

            const resp = await db.insert(MockInterview)
                .values({
                    mockId: uuidv4(),
                    jsonMockResp: normalizedJson,
                    jobPosition,
                    jobDesc,
                    jobExperience,
                    createdBy: user?.primaryEmailAddress?.emailAddress,
                    createdAt: moment().format('DD-MM-yyyy')
                }).returning({ mockId: MockInterview.mockId })

            if (resp) {
                setOpenDialog(false)
                router.push(`/dashboard/interview/${resp[0]?.mockId}`)
            }
        } catch (error) {
            console.error("Failed to parse AI response", error)
            alert('Sorry, I could not parse the AI response into questions. Please click Start Interview again.');
        }

        setLoading(false)
    }

    return (
        <div>
            <div
                className="p-10 border rounded-lg bg-secondary hover:scale-105 hover:shadow-md cursor-pointer transition-all border-dashed"
                onClick={() => setOpenDialog(true)}
            >
                <h2 className="text-lg text-center">+ Add New</h2>
            </div>

            <Dialog open={openDialog} onOpenChange={setOpenDialog}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-2xl">Tell us more about your job interview</DialogTitle>
                        <DialogDescription>
                            Fill out the form below to generate a mock interview tailored to your role.
                        </DialogDescription>
                    </DialogHeader>

                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                            <h3 className="text-lg font-bold">Job Details</h3>

                            <FormField
                                control={form.control}
                                name="jobPosition"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Job Role/Job Position</FormLabel>
                                        <FormControl>
                                            <Input placeholder="Ex. Full Stack Developer" required {...field} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="jobDesc"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Job Description/Tech Stack</FormLabel>
                                        <FormControl>
                                            <Textarea placeholder="Ex. React, Angular, NodeJs, MySql etc" required {...field} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="jobExperience"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Years of Experience</FormLabel>
                                        <FormControl>
                                            <Input placeholder="Ex. 5" type="number" max="100" required {...field} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <div className="flex justify-end gap-4">
                                <Button type="button" variant="ghost" onClick={() => setOpenDialog(false)}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={loading}>
                                    {loading ? (
                                        <>
                                            <LoaderCircle className="animate-spin mr-2" />
                                            Generating from AI...
                                        </>
                                    ) : (
                                        'Start Interview'
                                    )}
                                </Button>
                            </div>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>
        </div>
    )
}

export default AddNewInterview
