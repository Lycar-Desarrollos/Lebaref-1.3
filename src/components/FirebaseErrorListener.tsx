
'use client';

import { useEffect } from 'react';
import { errorEmitter } from '@/lib/error-emitter';
import type { FirestorePermissionError } from '@/lib/errors';
import { useToast } from '@/hooks/use-toast';
import { auth } from '@/lib/firebase';

export function FirebaseErrorListener() {
  const { toast } = useToast();

  useEffect(() => {
    const handlePermissionError = (error: FirestorePermissionError) => {
      // Al cerrar sesion, las lecturas que quedan abiertas fallan porque ya no hay usuario.
      // No es un error real para la persona: se ignora (solo lecturas; las escrituras siguen avisando).
      if (!auth.currentUser && (error.context.operation === 'list' || error.context.operation === 'get')) {
        return;
      }
      console.error(error);
      
      // We can use a toast to notify the user in a less intrusive way
      // while still getting the detailed console error.
      toast({
        variant: "destructive",
        title: "Error de Permisos",
        description: "No tienes permiso para realizar esta acción.",
      });

      // For development, we throw the error to make it visible in the Next.js overlay
      if (process.env.NODE_ENV === 'development') {
        throw error;
      }
    };

    errorEmitter.on('permission-error', handlePermissionError);

    return () => {
      errorEmitter.off('permission-error', handlePermissionError);
    };
  }, [toast]);

  return null; // This component does not render anything
}
