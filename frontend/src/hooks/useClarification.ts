import { useState, useCallback, useRef } from 'react'

export interface UseClarificationOptions {
  dataChannelRef: React.MutableRefObject<RTCDataChannel | null>
}

export interface ClarificationState {
  isPending: boolean
  pendingMessageId: string | null
}

export function useClarification(options: UseClarificationOptions) {
  const { dataChannelRef } = options

  const [state, setState] = useState<ClarificationState>({
    isPending: false,
    pendingMessageId: null
  })

  const originalInstructionsRef = useRef<string>('')

  const updateOriginalInstructions = useCallback((instructions: string) => {
    originalInstructionsRef.current = instructions
  }, [])

  const requestClarification = useCallback((messageId: string, messageText: string) => {
    const dc = dataChannelRef.current
    if (!dc || dc.readyState !== 'open') {
      console.warn('Data channel not open, cannot request clarification')
      return
    }
    if (state.isPending) {
      console.warn('Clarification already pending, ignoring request')
      return
    }

    setState({ isPending: true, pendingMessageId: messageId })
    console.log('Requesting clarification for message:', messageId)

    // 1. Add visible message to conversation
    dc.send(JSON.stringify({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{
          type: 'input_text',
          text: 'Nerozumím, můžeš to vysvětlit jednodušeji?'
        }]
      }
    }))

    // 2. Temporarily update instructions for clarification
    const clarificationInstructions = `${originalInstructionsRef.current}

# SPECIAL REQUEST: Clarification Needed
The student didn't understand your last message: "${messageText.substring(0, 200)}${messageText.length > 200 ? '...' : ''}"

Please explain this in simpler terms. You may:
1. Use shorter sentences and simpler vocabulary
2. Speak more slowly and clearly
3. Provide Czech translations for difficult words
4. Give examples to illustrate your point

Be encouraging - it's okay to not understand!
After explaining, return to normal conversation.`

    dc.send(JSON.stringify({
      type: 'session.update',
      session: {
        instructions: clarificationInstructions
      }
    }))

    // 3. Trigger the clarification response
    dc.send(JSON.stringify({ type: 'response.create' }))
  }, [dataChannelRef, state.isPending])

  const onResponseComplete = useCallback(() => {
    if (!state.isPending) return

    const dc = dataChannelRef.current
    if (!dc || dc.readyState !== 'open') {
      console.warn('Data channel not open, cannot restore instructions')
      setState({ isPending: false, pendingMessageId: null })
      return
    }

    console.log('Restoring original instructions after clarification')

    // 4. Restore original instructions
    dc.send(JSON.stringify({
      type: 'session.update',
      session: {
        instructions: originalInstructionsRef.current
      }
    }))

    setState({ isPending: false, pendingMessageId: null })
  }, [dataChannelRef, state.isPending])

  return {
    isPending: state.isPending,
    pendingMessageId: state.pendingMessageId,
    requestClarification,
    onResponseComplete,
    updateOriginalInstructions
  }
}
