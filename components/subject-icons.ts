import {
  Atom,
  BookOpen,
  BookText,
  Calculator,
  Dna,
  FlaskConical,
  Globe,
  Languages,
} from 'lucide-react';

export function getSubjectIcon(subject: string) {
  switch (subject.toLowerCase()) {
    case 'chemistry':
      return { Icon: FlaskConical, color: 'text-violet-500 dark:text-violet-400' };
    case 'physics':
      return { Icon: Atom, color: 'text-sky-500 dark:text-sky-400' };
    case 'biology':
      return { Icon: Dna, color: 'text-emerald-500 dark:text-emerald-400' };
    case 'mathematics':
      return { Icon: Calculator, color: 'text-amber-500 dark:text-amber-400' };
    case 'arabic':
      return { Icon: BookText, color: 'text-indigo-500 dark:text-indigo-400' };
    case 'english':
    case 'french':
    case 'german':
      return { Icon: Languages, color: 'text-blue-500 dark:text-blue-400' };
    case 'geology':
      return { Icon: Globe, color: 'text-teal-500 dark:text-teal-400' };
    default:
      return { Icon: BookOpen, color: 'text-fuchsia-500 dark:text-fuchsia-400' };
  }
}
