# Custom Instructions Guide

This guide explains how to use custom instructions to personalize your English learning experience.

## Overview

The English Tutor supports two types of custom instructions:

1. **Global Custom Instructions** - Apply to all topics
2. **Per-Topic Instructions** - Apply only to specific topics

Both types of instructions are combined when you start a lesson, allowing you to fine-tune the AI tutor's behavior.

## How Instructions Work

### Hard vs Soft Instructions

The system uses a "Hard vs Soft" instruction philosophy:

**Hard Instructions (Fixed)**
- Teaching persona based on your age group (child/teen/adult)
- Difficulty level adjustments (beginner/elementary/intermediate)
- Core teaching constraints (sentence length, vocabulary complexity)
- Safety rules (age-appropriate content, English-only responses)

**Soft Instructions (Dynamic)**
- Current lesson topic and goal
- Vocabulary review (max 3 words per session)
- **Your custom instructions** (global + per-topic)

Your custom instructions are added to the "soft" layer, allowing you to personalize the teaching style without breaking the core teaching framework.

## Global Custom Instructions

Global instructions apply to **all topics** and are ideal for preferences that should always be followed.

### Setting Global Instructions

1. Click **Settings** in the navigation
2. Scroll to **Custom Instructions (optional, advanced)**
3. Enter your instructions
4. Click **Save Profile**

### Good Examples

**Focus on specific skills:**
```
Focus on pronunciation and slow down when I make pronunciation mistakes.
```

**Adjust teaching style:**
```
Be more patient with my mistakes. Don't move on too quickly.
```

**Add encouraging feedback:**
```
Celebrate every small success and make me feel good about my progress.
```

**Reduce complexity:**
```
Use only very simple words. Speak slowly and clearly.
```

**Add specific teaching methods:**
```
When I make a mistake, correct me gently and have me repeat the correct phrase.
```

### What NOT to Do

❌ **Don't contradict the core teaching style:**
```
Speak only in French and translate to English.
```
This breaks the "English-only" safety rule.

❌ **Don't request unsafe content:**
```
Use scary or violent examples.
```
This violates age-appropriate content rules.

❌ **Don't overload with too many instructions:**
```
Focus on grammar, vocabulary, pronunciation, listening, speaking, reading,
writing, idioms, phrasal verbs, slang, formal language, informal language,
and cultural context at the same time.
```
Keep it focused on 1-3 main points.

## Per-Topic Custom Instructions

Per-topic instructions apply only when you're learning that specific topic. They're perfect for topic-specific teaching strategies.

### Creating Topics with Custom Instructions

1. Click **Topics** in the navigation
2. Click **Create Custom Topic**
3. Fill in:
   - **Name**: Topic title (e.g., "Cooking")
   - **Description**: What the topic covers
   - **Practice Phrases** (optional): Example sentences
   - **Additional Instructions** (optional): Topic-specific teaching guidance
4. Click **Create Topic**

### Good Per-Topic Examples

**For "Cooking" topic:**
```
Use cooking verbs like "chop", "stir", "boil".
Create scenarios where I'm following a recipe.
```

**For "Dinosaurs" topic:**
```
Focus on adjectives like "huge", "fierce", "ancient".
Make it exciting and adventurous.
```

**For "Job Interview" topic:**
```
Use formal language. Practice common interview questions.
Correct me if I use informal expressions.
```

**For "Doctor's Office" topic:**
```
Teach medical vocabulary. Practice explaining symptoms.
Focus on asking questions politely.
```

### Editing Topic Instructions

1. Click **Topics** in the navigation
2. Find your custom topic
3. Click **Edit**
4. Update **Additional Instructions**
5. Click **Save Changes**

## How Instructions Combine

When you start a lesson, the AI receives instructions in this order:

```
1. IDENTITY (Hard)
   - Your age group persona (e.g., "friendly teacher for children")
   - Your difficulty level (e.g., "beginner - basic vocabulary")

2. CURRENT MISSION (Soft)
   - Topic name and description
   - Primary learning goal

3. VOCABULARY REVIEW (Soft)
   - Up to 3 words that need practice
   - Elicitation instructions (create situations where you must use the words)

4. CUSTOM INSTRUCTIONS (Soft)
   - Global: [Your global custom instructions]
   - Topic-specific: [Instructions from the topic you selected]

5. CONSTRAINTS (Hard)
   - Sentence length limits
   - Vocabulary complexity rules
   - Always end with a question

6. SAFETY (Hard)
   - Age-appropriate content
   - English-only responses
```

**Example combined result:**

```
Global: "Focus on pronunciation and speak slowly"
Topic-specific: "Use cooking verbs like chop, stir, boil"

Result: The AI will focus on pronunciation while using cooking vocabulary,
speaking slowly and clearly.
```

## Advanced Tips

### Use Case-Specific Instructions

Instead of generic instructions, be specific about what you want:

**Generic (Less Effective):**
```
Be a good teacher.
```

**Specific (More Effective):**
```
When I hesitate, give me hints rather than the full answer.
Wait for me to finish speaking before correcting mistakes.
```

### Combine with Student Profile Settings

Your student profile settings (Settings page) work together with custom instructions:

- **Level**: Affects vocabulary complexity automatically
- **Age Group**: Affects teaching persona automatically
- **Gamification Level**: Affects how playful the lesson is
- **Interests**: Used to personalize conversation examples
- **Custom Instructions**: Your specific teaching preferences

**Example effective combination:**
```
Profile:
- Level: Intermediate
- Age Group: Adult
- Gamification: 20% (professional)
- Interests: [technology, business]

Global Custom Instructions:
Focus on business vocabulary and professional communication skills.

Topic "Job Interview" Instructions:
Practice answering behavioral questions using the STAR method.
```

### Testing Your Instructions

After adding custom instructions:

1. Start a conversation with the topic
2. Pay attention to whether the AI follows your guidance
3. If it doesn't work as expected, try:
   - Making instructions more specific
   - Reducing the number of instructions (focus on 1-2 key points)
   - Rephrasing to be clearer

### Iterative Refinement

Custom instructions work best when refined over time:

1. **Start simple** - Add 1-2 instructions
2. **Test** - Have a conversation
3. **Observe** - Does the AI follow your guidance?
4. **Refine** - Adjust wording or add specificity
5. **Repeat** - Keep improving until it works well

## Real-World Examples

### Example 1: Young Child (Age 7, Beginner)

**Profile:**
- Level: Beginner
- Age Group: Child
- Gamification: 90%

**Global Custom Instructions:**
```
Use lots of encouragement like "Great job!" and "Well done!"
If I get stuck, give me multiple choice options.
```

**Topic "Animals" Instructions:**
```
Make animal sounds and ask me to guess the animal.
Focus on simple adjectives like big, small, fast, slow.
```

### Example 2: Teenager (Age 15, Elementary)

**Profile:**
- Level: Elementary
- Age Group: Teen
- Gamification: 50%

**Global Custom Instructions:**
```
Don't be too childish. Use examples relevant to teenagers.
Focus on conversational English, not textbook phrases.
```

**Topic "Music" Instructions:**
```
Talk about popular music styles. Use words like rhythm, melody, lyrics.
Ask about my favorite songs and artists.
```

### Example 3: Adult Professional (Age 35, Intermediate)

**Profile:**
- Level: Intermediate
- Age Group: Adult
- Gamification: 10%

**Global Custom Instructions:**
```
Focus on business English and professional communication.
Correct grammar mistakes immediately but politely.
```

**Topic "Meetings" Instructions:**
```
Practice formal meeting language: "I'd like to propose", "Could we discuss".
Simulate a professional meeting scenario.
```

## Troubleshooting

### "The AI doesn't follow my instructions"

**Possible causes:**
1. Instructions conflict with hard rules (e.g., asking to speak another language)
2. Instructions are too vague
3. Too many instructions at once

**Solutions:**
- Make instructions more specific
- Focus on 1-2 key points
- Ensure instructions align with the teaching framework

### "I want more control over vocabulary"

The system automatically selects max 3 vocabulary words from your SRS (Spaced Repetition System) that are due for review. You can't directly specify vocabulary in custom instructions, but you can:

1. Influence which words appear by marking words for review in the Vocabulary page
2. Use topic descriptions to hint at vocabulary (e.g., "Focus on cooking verbs")

### "The gamification level doesn't seem to work"

Gamification level (0-100%) is automatic:
- **0-40%**: Professional, focused learning
- **40-70%**: Balanced with occasional games
- **70-100%**: Very playful with game modes

If you want to override this, use custom instructions:
```
Make this more playful even though my gamification is low.
```

## Best Practices Summary

✅ **Do:**
- Keep instructions clear and specific
- Focus on 1-3 main teaching preferences
- Test and refine over time
- Use per-topic instructions for topic-specific needs
- Use global instructions for universal preferences

❌ **Don't:**
- Contradict hard safety rules (English-only, age-appropriate)
- Overload with too many instructions
- Use vague instructions like "be better"
- Request specific vocabulary (use topic descriptions instead)
- Expect perfect adherence (AI is adaptive, not robotic)

---

Happy learning! Remember, the best custom instructions are those that help **you** learn more effectively. Experiment and find what works for your learning style.
