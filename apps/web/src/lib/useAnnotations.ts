import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Annotation, type AnnotationView } from "./api";

export const annotationsKey = (view: AnnotationView) => ["annotations", view] as const;

// One list request per view; the per-todo lookup reads from that cached list.
export function useAnnotations(view: AnnotationView) {
  const qc = useQueryClient();
  const key = annotationsKey(view);
  const query = useQuery({ queryKey: key, queryFn: () => api.listAnnotations(view), staleTime: Infinity });

  const save = useMutation({
    mutationFn: ({ todoId, body }: { todoId: string; body: string }) =>
      api.saveAnnotation(todoId, view, body),
    onSuccess: (saved) => {
      qc.setQueryData<Annotation[]>(key, (old = []) => [
        ...old.filter((a) => a.todoId !== saved.todoId),
        saved,
      ]);
    },
  });

  const remove = useMutation({
    mutationFn: (todoId: string) => api.deleteAnnotation(todoId, view),
    onSuccess: (_void, todoId) => {
      qc.setQueryData<Annotation[]>(key, (old = []) => old.filter((a) => a.todoId !== todoId));
    },
  });

  const annotationFor = (todoId: string): Annotation | undefined =>
    query.data?.find((a) => a.todoId === todoId);

  return { annotations: query.data ?? [], isLoading: query.isLoading, annotationFor, save, remove };
}
