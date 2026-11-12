import { NextResponse } from 'next/server';
import { SAMPLE_PRELIMS_QUESTIONS } from '@/lib/mock-data';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const subject = searchParams.get('subject');

  let questions = SAMPLE_PRELIMS_QUESTIONS;
  if (subject && subject !== 'All') {
    questions = questions.filter(q => q.subject.toLowerCase().includes(subject.toLowerCase()));
  }

  return NextResponse.json({
    success: true,
    total: questions.length,
    questions
  });
}
