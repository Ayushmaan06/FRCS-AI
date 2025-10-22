"use client"
import { Button } from '@/components/ui/button'
import Image from 'next/image'
import React, { useEffect, useState } from 'react'
import Webcam from 'react-webcam'
import useSpeechToText from 'react-hook-speech-to-text';
import { Mic, StopCircle } from 'lucide-react'
import { toast } from 'sonner'
import { chatSession } from '@/utils/GeminiAIModal'
import { db } from '@/utils/db'
import { UserAnswer } from '@/utils/schema'
import { useUser } from '@clerk/nextjs'
import moment from 'moment'

function RecordAnswerSection({mockInterviewQuestion,activeQuestionIndex,interviewData}) {
    const [userAnswer,setUserAnswer]=useState('');
    const {user}=useUser();
  const [loading,setLoading]=useState(false);
  const [supportStatus, setSupportStatus] = useState('checking');
  const [seconds, setSeconds] = useState(0);
    const {
        error,
        interimResult,
        isRecording,
        results,
        startSpeechToText,
        stopSpeechToText,
        setResults
   
      } = useSpeechToText({
        continuous:false,
        useLegacyResults: false,
        speechRecognitionProperties: {
          interimResults: true,
          lang: 'en-US'
        },
        onError: (e) => {
          console.error('Speech recognition error', e);
          toast("Recording error. Please allow microphone access or try Chrome/Edge.");
        }
      });

      // Detect browser support for Web Speech API
      useEffect(()=>{
        const supported = typeof window!=='undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
        setSupportStatus(supported ? 'ok' : 'unsupported');
      },[])

      // simple timer for UX feedback during recording
      useEffect(()=>{
        let id;
        if(isRecording){
          setSeconds(0);
          id = setInterval(()=> setSeconds((s)=>s+1), 1000);
        }
        return ()=>{ if(id) clearInterval(id); };
      },[isRecording])

      useEffect(()=>{
       
        results?.map((result)=>(
            setUserAnswer(prevAns=>prevAns+result?.transcript)
        ))
      
      },[results])

      useEffect(()=>{
        if(!isRecording&&userAnswer?.length>10)
        {
          UpdateUserAnswer();
        } 
      },[userAnswer])
         
      // Ask for mic permission explicitly to avoid Brave/Edge silent failures
      const ensureMicPermission = async () => {
        try{
          if(navigator?.mediaDevices?.getUserMedia){
            const stream = await navigator.mediaDevices.getUserMedia({audio:true});
            // immediately stop tracks; we just wanted the permission grant
            stream.getTracks().forEach(t=>t.stop());
          }
        }catch(err){
          console.error('Microphone permission error', err);
          throw err;
        }
      }

      const StartStopRecording=async()=>{
        if(supportStatus!== 'ok'){
          toast("Speech recognition not supported by this browser. Try Chrome or enable microphone permissions.");
          return;
        }
        try{
          if(isRecording){
            stopSpeechToText()
          }else{
            await ensureMicPermission();
            startSpeechToText();
          }
        }catch(e){
          toast("Could not access microphone. Check Brave/Edge site permissions and OS privacy settings.");
        }
      }

      const UpdateUserAnswer=async()=>{

        console.log(userAnswer)
        setLoading(true)
        const feedbackPrompt="Question:"+mockInterviewQuestion[activeQuestionIndex]?.question+
        ", User Answer:"+userAnswer+",Depends on question and user answer for give interview question "+
        " please give us rating for answer and feedback as area of improvmenet if any "+
        "in just 3 to 5 lines to improve it in JSON format with rating field and feedback field";

        const result=await chatSession.sendMessage(feedbackPrompt);
    const mockJsonResp=(result.response.text()).replace('```json','').replace('```','');
    const safeParseJson = (text) => {
      let t = text.replace(/```json/g, '').replace(/```/g, '').trim();
      try { return JSON.parse(t); } catch (e) { }
      const startObj = t.indexOf('{');
      const startArr = t.indexOf('[');
      let start = -1;
      if (startObj === -1) start = startArr;
      else if (startArr === -1) start = startObj;
      else start = Math.min(startObj, startArr);
      if (start === -1) throw new Error('No JSON object found in AI response');
      const opening = t[start];
      const closing = opening === '{' ? '}' : ']';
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
      return JSON.parse(sanitized);
    }
    const JsonFeedbackResp=safeParseJson(mockJsonResp);
        const resp=await db.insert(UserAnswer)
        .values({
          mockIdRef:interviewData?.mockId,
          question:mockInterviewQuestion[activeQuestionIndex]?.question,
          correctAns:mockInterviewQuestion[activeQuestionIndex]?.answer,
          userAns:userAnswer,
          feedback:JsonFeedbackResp?.feedback,
          rating:JsonFeedbackResp?.rating,
          userEmail:user?.primaryEmailAddress?.emailAddress,
          createdAt:moment().format('DD-MM-yyyy')
        })

        if(resp)
        {
          toast('User Answer recorded successfully');
          setUserAnswer('');
          setResults([]);
        }
        setResults([]);
        
          setLoading(false);
      }


  return (
    <div className='flex items-center justify-center flex-col'>
        <div className='flex flex-col mt-20 justify-center items-center bg-black rounded-lg p-5'>
            <Image src={'/webcam.png'} width={200} height={200} alt='webcam' 
            className='absolute'/>
            <Webcam
            mirrored={true}
            style={{
                height:500,
                width:500,
                zIndex:10,
            }}
            />
        </div>
        {/* Live recording feedback */}
        <div className='h-16 mt-4 w-full max-w-[500px] flex flex-col items-center justify-center'>
          {supportStatus==='unsupported' && (
            <p className='text-sm text-red-600'>Speech recognition not supported. Please use Chrome/Edge.</p>
          )}
          {isRecording && (
            <div className='flex items-center gap-3 text-primary'>
              <span className='inline-block h-3 w-3 rounded-full bg-red-500 animate-pulse'></span>
              <span className='font-medium'>Listening… {seconds}s</span>
            </div>
          )}
          {!isRecording && interimResult && (
            <p className='text-xs text-gray-500'>Last interim: {interimResult}</p>
          )}
        </div>
        <Button 
        disabled={loading}
        variant="outline" className="my-10"
        onClick={StartStopRecording}
        >
            {isRecording?
            <h2 className='text-red-600 animate-pulse flex gap-2 items-center'>
                <StopCircle/>Stop Recording
            </h2>
            :
            
            <h2 className='text-primary flex gap-2 items-center'>
              <Mic/>  Record Answer</h2> }</Button>
      
     
    </div>
  )
}

export default RecordAnswerSection