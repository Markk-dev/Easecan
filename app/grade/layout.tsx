/* The grader's pages share its stylesheet and the reUI component layer. */
import '@/components/grade/grade.css';
import '../ui.css';

export default function GradeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
