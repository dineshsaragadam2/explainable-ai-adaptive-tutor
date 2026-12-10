import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  learningHistory,
  notifications,
  parents,
  questionOptions,
  questions,
  quizAttempts,
  quizzes,
  studentAnswers,
  studentParentLinks,
  students,
  subjects,
  teachers,
  topics,
  users,
} from './schema.ts';
import { hashPassword } from '../lib/crypto.ts';
import { recomputeStudentAnalyticsAndRecommendations } from '../services/adaptiveEngine.ts';

let seedPromise: Promise<void> | null = null;

interface SeedTopicInput {
  slug: string;
  title: string;
  summary: string;
  recommendedDifficulty: 'Easy' | 'Medium' | 'Hard';
  learningMaterial: string;
  questions: Array<{
    questionText: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    marks: number;
    explanation: string;
    options: [string, string, string, string];
    correctIndex: number;
  }>;
}

interface SeedSubjectInput {
  slug: string;
  name: string;
  description: string;
  iconName: string;
  difficultyLevel: string;
  accentColor: string;
  topics: SeedTopicInput[];
}

const CURRICULUM: SeedSubjectInput[] = [
  {
    slug: 'java-programming',
    name: 'Java Programming',
    description:
      'Master core Java syntax, object-oriented design, memory model, collections, and resilient exception handling.',
    iconName: 'Code2',
    difficultyLevel: 'Intermediate',
    accentColor: '#3478F6',
    topics: [
      {
        slug: 'variables',
        title: 'Variables & Scope',
        summary: 'Local, instance, and static variables with lexical block lifetimes.',
        recommendedDifficulty: 'Easy',
        learningMaterial:
          'In Java, variables hold typed values in memory.\n1. Local variables live inside methods or blocks and must be initialized before reading.\n2. Instance variables belong to each object on the heap and receive default values.\n3. Static (class) variables are shared across all instances of a class.\nTip: Prefer the narrowest scope possible and use final for constants.',
        questions: [
          {
            questionText: 'Which Java keyword prevents a variable reference from being reassigned after initialization?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'The final keyword makes a variable constant once assigned.',
            options: ['static', 'final', 'volatile', 'transient'],
            correctIndex: 1,
          },
          {
            questionText: 'What happens if you read an uninitialized local variable inside a Java method?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Local variables have no default value in Java; reading one before assignment causes a compile-time error.',
            options: [
              'It defaults to 0 or null',
              'It causes a NullPointerException at runtime',
              'It fails to compile',
              'It prints undefined',
            ],
            correctIndex: 2,
          },
          {
            questionText: 'Where are Java instance variables stored during program execution?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Instance variables are part of the object state, so they reside on the heap alongside their owning object.',
            options: ['JVM Stack frame', 'Heap memory inside the object', 'Program Counter register', 'Native method stack'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'data-types',
        title: 'Data Types & Casting',
        summary: 'Primitive types, wrapper classes, autoboxing, and narrowing vs widening conversions.',
        recommendedDifficulty: 'Easy',
        learningMaterial:
          'Java has 8 primitive types (byte, short, int, long, float, double, boolean, char) and reference types.\nWidening conversion (int -> long -> double) happens implicitly without data loss. Narrowing conversion (double -> int) requires an explicit cast and truncates decimals.',
        questions: [
          {
            questionText: 'How many bits does a Java int primitive occupy?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'In Java, int is always a 32-bit signed two’s-complement integer across all platforms.',
            options: ['16 bits', '32 bits', '64 bits', 'Platform dependent'],
            correctIndex: 1,
          },
          {
            questionText: 'What is the output of: int x = (int) 7.9; System.out.println(x);',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Explicit narrowing cast from double to int truncates the fractional part rather than rounding.',
            options: ['8', '7', '7.9', 'Compilation error'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'operators',
        title: 'Operators & Precedence',
        summary: 'Arithmetic, bitwise, short-circuit logical operators, and evaluation order.',
        recommendedDifficulty: 'Easy',
        learningMaterial:
          'Short-circuit operators (&& and ||) stop evaluating the right-hand operand as soon as the outcome is determined, preventing NullPointerExceptions in guards like (obj != null && obj.isValid()).',
        questions: [
          {
            questionText: 'Which operator guarantees short-circuit evaluation when the left operand is false?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'The && operator skips evaluating the right-hand side if the left side is false.',
            options: ['&', '&&', '|', '^'],
            correctIndex: 1,
          },
          {
            questionText: 'What is the value of 10 + 20 / 5 * 2 in Java?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Division and multiplication share higher precedence than addition and evaluate left-to-right: 20/5=4, 4*2=8, 10+8=18.',
            options: ['12', '18', '6', '14'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'conditionals',
        title: 'Conditional Statements',
        summary: 'if-else chains, switch expressions, and ternary branching.',
        recommendedDifficulty: 'Easy',
        learningMaterial:
          'Modern Java supports both classic switch statements (watch out for missing break fall-through!) and arrow switch expressions (case X -> value) that eliminate accidental fall-through.',
        questions: [
          {
            questionText: 'What happens in a classic switch statement if a matching case omits break?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Control falls through into subsequent case blocks until a break or the end of the switch is reached.',
            options: [
              'Compilation fails',
              'Execution falls through to the next case',
              'Only default executes',
              'An exception is thrown',
            ],
            correctIndex: 1,
          },
          {
            questionText: 'Which expression is equivalent to: if (a > b) max = a; else max = b;?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'The ternary operator condition ? trueVal : falseVal cleanly expresses conditional assignment.',
            options: ['max = a > b : a ? b;', 'max = (a > b) ? a : b;', 'max = if (a > b) a else b;', 'max = a ?? b;'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'loops',
        title: 'Loops & Iteration',
        summary: 'for, while, do-while, enhanced for-each loops, and loop invariants.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Use for loops when bounds are known, while when waiting on a condition, and do-while when the body must execute at least once. Remember that break exits the nearest enclosing loop while continue skips to the next iteration.',
        questions: [
          {
            questionText: 'Which loop is guaranteed to execute its body at least one time?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'do-while evaluates its loop condition after executing the loop body.',
            options: ['for', 'while', 'do-while', 'enhanced for-each'],
            correctIndex: 2,
          },
          {
            questionText: 'How many times does the loop run: for (int i = 1; i <= 10; i += 2)?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'i takes values 1, 3, 5, 7, 9 — 5 iterations before i becomes 11.',
            options: ['4', '5', '6', '10'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'arrays',
        title: 'Arrays',
        summary: 'Fixed-size contiguous arrays, indexing, traversal, 2D matrices, and common pitfalls.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Arrays in Java store fixed-length sequences of a single type in contiguous memory.\nKey rules:\n1. Zero-based indexing: valid indices for arr of length n are 0 to n - 1.\n2. Access arr.length (a field, not a method) to prevent ArrayIndexOutOfBoundsException.\n3. Two-dimensional arrays are arrays of arrays (int[][] grid = new int[rows][cols]).\n4. Arrays.copyOf and System.arraycopy clone elements safely instead of copying references.',
        questions: [
          {
            questionText: 'What is the valid index range for a Java array declared as int[] scores = new int[5];?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Java arrays are zero-indexed, so an array of length 5 has indices 0, 1, 2, 3, and 4.',
            options: ['1 to 5', '0 to 4', '0 to 5', '1 to 4'],
            correctIndex: 1,
          },
          {
            questionText: 'Which property returns the number of elements in a Java array arr?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Arrays expose a final field arr.length (unlike String.length() or List.size()).',
            options: ['arr.size()', 'arr.length()', 'arr.length', 'arr.count'],
            correctIndex: 2,
          },
          {
            questionText: 'What exception is thrown when accessing arr[arr.length]?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Index arr.length is one past the last valid element, triggering ArrayIndexOutOfBoundsException.',
            options: [
              'NullPointerException',
              'ArrayIndexOutOfBoundsException',
              'IllegalArgumentException',
              'IndexOutOfRangeError',
            ],
            correctIndex: 1,
          },
          {
            questionText: 'What happens if you assign int[] b = a; and then modify b[0] = 99;?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Assigning array variables copies the reference, so a and b point to the exact same heap array.',
            options: [
              'Only b[0] changes; a[0] stays unchanged',
              'Both a[0] and b[0] become 99',
              'A compile error occurs',
              'b becomes a deep clone of a',
            ],
            correctIndex: 1,
          },
          {
            questionText: 'What is the time complexity of looking up an element by index in a Java array, and why?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Because elements occupy contiguous memory slots of equal size, address = base + index * stride computes in O(1).',
            options: [
              'O(n) because Java scans from index 0',
              'O(log n) via binary search',
              'O(1) via contiguous base-plus-offset addressing',
              'O(n log n) due to bounds checking',
            ],
            correctIndex: 2,
          },
          {
            questionText: 'Which method sorts an integer array in ascending order in-place using Dual-Pivot Quicksort?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'java.util.Arrays.sort(int[]) uses Dual-Pivot Quicksort for primitive arrays.',
            options: ['Collections.sort(arr)', 'Arrays.sort(arr)', 'arr.sort()', 'System.sort(arr)'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'oop',
        title: 'Object-Oriented Programming',
        summary: 'Encapsulation, inheritance, polymorphism, interfaces, and dynamic method dispatch.',
        recommendedDifficulty: 'Hard',
        learningMaterial:
          'Java OOP revolves around 4 pillars:\n1. Encapsulation: hide fields with private and expose controlled getters/methods.\n2. Inheritance: reuse and specialize classes with extends.\n3. Polymorphism: override methods so runtime object types determine behavior.\n4. Abstraction: define contracts with interfaces and abstract classes.',
        questions: [
          {
            questionText: 'Which OOP principle hides internal state behind private fields and public methods?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Encapsulation bundles data and methods while restricting direct field access.',
            options: ['Polymorphism', 'Encapsulation', 'Inheritance', 'Overloading'],
            correctIndex: 1,
          },
          {
            questionText: 'At runtime, when a Parent reference points to a Child object and calls an overridden method, which version runs?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Java uses dynamic method dispatch (virtual method invocation) based on the actual runtime object.',
            options: ['Parent method', 'Child overridden method', 'Both execute sequentially', 'Compile-time ambiguity error'],
            correctIndex: 1,
          },
          {
            questionText: 'Why does Java prohibit multiple inheritance of classes while allowing multiple interfaces?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Avoiding multiple class state inheritance prevents the Diamond Problem of conflicting inherited fields and implementations.',
            options: [
              'Interfaces cannot define any methods',
              'To avoid state/implementation ambiguity known as the Diamond Problem',
              'JVM cannot allocate two constructors',
              'Interfaces are resolved only at runtime',
            ],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'collections',
        title: 'Collections Framework',
        summary: 'ArrayList, LinkedList, HashSet, HashMap, and choosing optimal collection structures.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Choose collections by operation profile:\n- ArrayList: O(1) indexed get, amortized O(1) append, O(n) mid-insert.\n- HashSet: O(1) average uniqueness checks.\n- HashMap: O(1) average key-value lookup using hashCode() and equals().\nCritical contract: If two objects are equal via equals(), they MUST return the same hashCode().',
        questions: [
          {
            questionText: 'Which collection guarantees unique elements with O(1) average lookup and no ordering guarantee?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'HashSet uses a backing hash table to enforce uniqueness in O(1) average time.',
            options: ['ArrayList', 'HashSet', 'LinkedList', 'PriorityQueue'],
            correctIndex: 1,
          },
          {
            questionText: 'What breaks if you override equals() on a key class used in HashMap without overriding hashCode()?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Equal objects may produce different hash codes, landing in different buckets so HashMap.get() fails to find keys.',
            options: [
              'The code fails to compile',
              'Equal keys may map to different buckets and fail lookup',
              'HashMap converts to TreeMap automatically',
              'Null keys become forbidden',
            ],
            correctIndex: 1,
          },
          {
            questionText: 'What is the worst-case bucket lookup complexity in Java 8+ HashMap when many keys collide and are Comparable?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Java 8+ converts high-collision linked buckets into balanced Red-Black trees, improving worst-case lookup from O(n) to O(log n).',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'exception-handling',
        title: 'Exception Handling',
        summary: 'Checked vs unchecked exceptions, try-catch-finally, and try-with-resources.',
        recommendedDifficulty: 'Hard',
        learningMaterial:
          'Checked exceptions (extending Exception, like IOException) must be caught or declared with throws. Unchecked exceptions (extending RuntimeException, like NullPointerException) represent programming bugs. Always prefer try-with-resources for AutoCloseable streams.',
        questions: [
          {
            questionText: 'Which block always executes after try/catch regardless of whether an exception was thrown?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'The finally block runs even when an exception occurs or a return statement executes inside try.',
            options: ['catch', 'throws', 'finally', 'default'],
            correctIndex: 2,
          },
          {
            questionText: 'Which exception category does NullPointerException belong to?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'NullPointerException extends RuntimeException, making it an unchecked exception.',
            options: ['Checked Exception', 'Unchecked (Runtime) Exception', 'JVM Fatal Error', 'Compile-time Warning'],
            correctIndex: 1,
          },
        ],
      },
    ],
  },
  {
    slug: 'data-structures',
    name: 'Data Structures & Algorithms',
    description:
      'Analyze time-space trade-offs across stacks, queues, trees, graphs, sorting, and dynamic programming.',
    iconName: 'GitBranch',
    difficultyLevel: 'Intermediate',
    accentColor: '#20B486',
    topics: [
      {
        slug: 'stacks-queues',
        title: 'Stacks & Queues',
        summary: 'LIFO and FIFO linear ADTs, monotonic stacks, and circular buffers.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Stacks follow LIFO (Last-In, First-Out) and power function call stacks, undo history, and balanced parenthesis checks. Queues follow FIFO (First-In, First-Out) and power BFS traversal and task scheduling.',
        questions: [
          {
            questionText: 'Which data structure is best suited for Breadth-First Search (BFS) on a graph?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'BFS explores nodes level by level using a FIFO Queue.',
            options: ['Stack', 'Queue', 'Min-Heap', 'Disjoint Set'],
            correctIndex: 1,
          },
          {
            questionText: 'What is the time complexity of push and pop on an array-backed stack (without resize)?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Both push and pop adjust the top index in constant O(1) time.',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            correctIndex: 0,
          },
          {
            questionText: 'How can you implement a FIFO Queue using two LIFO Stacks with amortized O(1) operations?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Push onto an input stack; when popping from an empty output stack, transfer all elements once so each element moves at most twice.',
            options: [
              'Sort both stacks on every enqueue',
              'Use an inbox stack for enqueue and reverse into an outbox stack lazily on dequeue',
              'Alternate pushes between stacks',
              'Use recursion on a single stack',
            ],
            correctIndex: 1,
          },
        ],
      },
      {
        slug: 'trees-graphs',
        title: 'Trees & Graph Traversal',
        summary: 'Binary search trees, DFS/BFS, topological sort, and shortest-path algorithms.',
        recommendedDifficulty: 'Hard',
        learningMaterial:
          'Inorder traversal of a Binary Search Tree (BST) yields keys in sorted ascending order. For weighted graphs with non-negative edges, Dijkstra’s algorithm finds shortest paths in O((V + E) log V) using a priority queue.',
        questions: [
          {
            questionText: 'Which traversal of a Binary Search Tree produces values in sorted ascending order?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Inorder traversal (Left -> Root -> Right) visits BST nodes in non-decreasing order.',
            options: ['Preorder', 'Inorder', 'Postorder', 'Level-order'],
            correctIndex: 1,
          },
          {
            questionText: 'Which algorithm fails if a graph contains negative edge weights?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Dijkstra’s greedy assumption breaks when negative edges can reduce an already-settled path.',
            options: ['Bellman-Ford', 'Dijkstra', 'BFS (unweighted)', 'Floyd-Warshall'],
            correctIndex: 1,
          },
        ],
      },
    ],
  },
  {
    slug: 'database-management',
    name: 'Database Management',
    description:
      'Design normalized relational schemas, write efficient SQL joins, and tune B-Tree indexes & ACID transactions.',
    iconName: 'Database',
    difficultyLevel: 'Intermediate',
    accentColor: '#FF9F1C',
    topics: [
      {
        slug: 'sql-joins-normalization',
        title: 'SQL Joins & Normalization',
        summary: 'INNER/LEFT joins, 1NF–3NF normal forms, and foreign key integrity.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Normalization eliminates update anomalies:\n- 1NF: Atomic column values.\n- 2NF: No partial dependency on a composite primary key.\n- 3NF: No transitive dependencies between non-key attributes.\nUse LEFT JOIN when you want all rows from the left table even when no right-table match exists.',
        questions: [
          {
            questionText: 'Which SQL JOIN returns all rows from the left table and matching rows (or NULL) from the right table?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'LEFT JOIN preserves unmatched left-side rows with NULLs for right-side columns.',
            options: ['INNER JOIN', 'LEFT JOIN', 'CROSS JOIN', 'SELF JOIN'],
            correctIndex: 1,
          },
          {
            questionText: 'Which normal form eliminates transitive dependencies among non-key attributes?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Third Normal Form (3NF) requires every non-key attribute to depend directly on the key, the whole key, and nothing but the key.',
            options: ['1NF', '2NF', '3NF', 'Unnormalized'],
            correctIndex: 2,
          },
          {
            questionText: 'What does the I in ACID database transactions guarantee?',
            difficulty: 'Hard',
            marks: 3,
            explanation: 'Isolation ensures concurrent transactions execute without exposing partial uncommitted state to each other.',
            options: ['Immutability', 'Indexing', 'Isolation', 'Integrity'],
            correctIndex: 2,
          },
        ],
      },
    ],
  },
  {
    slug: 'web-technologies',
    name: 'Web Technologies',
    description:
      'Build responsive modern web apps with semantic HTML, CSS Grid/Flexbox, TypeScript, REST APIs, and browser security.',
    iconName: 'Globe',
    difficultyLevel: 'Beginner',
    accentColor: '#3478F6',
    topics: [
      {
        slug: 'http-rest-apis',
        title: 'HTTP & RESTful APIs',
        summary: 'HTTP methods, status codes, stateless design, CORS, and secure authentication headers.',
        recommendedDifficulty: 'Easy',
        learningMaterial:
          'REST APIs rely on standard HTTP semantics: GET (idempotent read), POST (create), PUT/PATCH (update), DELETE (remove). Use 200/201 for success, 400 for validation errors, 401 for unauthenticated requests, and 403 for forbidden access.',
        questions: [
          {
            questionText: 'Which HTTP status code indicates the user is authenticated but lacks permission for the resource?',
            difficulty: 'Easy',
            marks: 1,
            explanation: '403 Forbidden means identity is known but authorization is denied (unlike 401 Unauthorized).',
            options: ['400', '401', '403', '404'],
            correctIndex: 2,
          },
          {
            questionText: 'Which HTTP methods are idempotent by specification?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Repeating GET, PUT, or DELETE produces the same server resource state, unlike POST.',
            options: ['POST and PATCH', 'GET, PUT, and DELETE', 'POST and GET', 'CONNECT and POST'],
            correctIndex: 1,
          },
        ],
      },
    ],
  },
  {
    slug: 'mathematics',
    name: 'Mathematics',
    description:
      'Strengthen discrete mathematics, probability, linear algebra, and asymptotic complexity proofs.',
    iconName: 'Sigma',
    difficultyLevel: 'Intermediate',
    accentColor: '#6366F1',
    topics: [
      {
        slug: 'probability-combinatorics',
        title: 'Probability & Bayes Theorem',
        summary: 'Conditional probability, independence, Bayes rule, and expected value.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Bayes Theorem updates prior belief P(A) given evidence B: P(A|B) = P(B|A) * P(A) / P(B). Remember that P(A and B) = P(A) * P(B) only when A and B are independent events.',
        questions: [
          {
            questionText: 'If two fair 6-sided dice are rolled, what is the probability that their sum equals 7?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'There are 6 favorable pairs out of 36 outcomes: (1,6), (2,5), (3,4), (4,3), (5,2), (6,1) -> 6/36 = 1/6.',
            options: ['1/12', '1/6', '1/4', '7/36'],
            correctIndex: 1,
          },
          {
            questionText: 'In Bayes theorem P(A|B) = P(B|A)P(A)/P(B), what is P(A) called?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'P(A) is the prior probability before observing evidence B.',
            options: ['Posterior', 'Likelihood', 'Prior probability', 'Marginal evidence'],
            correctIndex: 2,
          },
        ],
      },
    ],
  },
  {
    slug: 'computer-networks',
    name: 'Computer Networks',
    description:
      'Understand OSI/TCP-IP layers, DNS resolution, TLS handshakes, congestion control, and subnetting.',
    iconName: 'Network',
    difficultyLevel: 'Intermediate',
    accentColor: '#0EA5E9',
    topics: [
      {
        slug: 'tcp-udp-osi',
        title: 'TCP vs UDP & Transport Layer',
        summary: 'Three-way handshake, reliable ordered delivery, flow control, and low-latency datagrams.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'TCP establishes connections via a 3-way handshake (SYN, SYN-ACK, ACK) and guarantees ordered, lossless delivery. UDP skips connection setup and retransmission, making it ideal for real-time audio/video streaming and DNS queries.',
        questions: [
          {
            questionText: 'What is the exact packet sequence of the TCP three-way handshake?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Client sends SYN, server replies SYN-ACK, and client confirms with ACK.',
            options: ['ACK -> SYN -> FIN', 'SYN -> SYN-ACK -> ACK', 'SYN -> ACK -> SYN-ACK', 'HELLO -> OK -> DATA'],
            correctIndex: 1,
          },
          {
            questionText: 'Why is UDP preferred over TCP for live voice and video calls?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'Head-of-line blocking and TCP retransmissions introduce jitter; UDP prioritizes low latency.',
            options: [
              'UDP encrypts packets automatically',
              'UDP avoids retransmission stalls and handshake overhead',
              'UDP guarantees 100% packet delivery',
              'UDP operates at the Physical layer',
            ],
            correctIndex: 1,
          },
        ],
      },
    ],
  },
  {
    slug: 'artificial-intelligence',
    name: 'Artificial Intelligence',
    description:
      'Explore supervised learning, evaluation metrics, feature importance, and transparent explainable AI.',
    iconName: 'BrainCircuit',
    difficultyLevel: 'Advanced',
    accentColor: '#8B5CF6',
    topics: [
      {
        slug: 'explainable-ai-models',
        title: 'Explainable AI & Evaluation',
        summary: 'Interpretability vs black-box models, feature attribution, precision/recall, and causal clarity.',
        recommendedDifficulty: 'Medium',
        learningMaterial:
          'Explainable AI (XAI) bridges model outputs and human trust.\n- Rule-based systems provide exact, auditable IF-THEN logic.\n- Feature attribution methods quantify how much each input feature pushed a prediction up or down.\n- Correlation vs Causation: Always verify whether a feature merely correlates with outcomes or directly triggers a rule.',
        questions: [
          {
            questionText: 'Why is distinguishing correlation from causation critical in educational AI tutors?',
            difficulty: 'Easy',
            marks: 1,
            explanation: 'Acting on spurious correlations can misdirect students, whereas causal factors identify actionable study steps.',
            options: [
              'Correlated features cannot be plotted on charts',
              'Interventions only improve learning when targeting true causal bottlenecks',
              'Causation requires zero training data',
              'Correlation always equals 1.0',
            ],
            correctIndex: 1,
          },
          {
            questionText: 'Which metric balances both Precision and Recall via their harmonic mean?',
            difficulty: 'Medium',
            marks: 2,
            explanation: 'The F1-score is 2 * (Precision * Recall) / (Precision + Recall).',
            options: ['ROC-AUC', 'F1-Score', 'Mean Squared Error', 'Accuracy'],
            correctIndex: 1,
          },
        ],
      },
    ],
  },
];

export async function seedSampleBaselineForStudent(
  studentId: number,
  userId: number,
): Promise<void> {
  // Check if student already has quiz attempts
  const existingAttempts = await db
    .select({ total: count() })
    .from(quizAttempts)
    .where(eq(quizAttempts.studentId, studentId));

  if ((existingAttempts[0]?.total ?? 0) > 0) {
    return;
  }

  const allTopics = await db.select().from(topics);
  const allQuizzes = await db.select().from(quizzes);
  const allQuestions = await db.select().from(questions);
  const allOptions = await db.select().from(questionOptions);

  const topicBySlug = new Map(allTopics.map((t) => [t.slug, t]));
  const quizByTopicId = new Map(allQuizzes.map((q) => [q.topicId, q]));
  const optionsByQId = new Map<number, typeof allOptions>();
  for (const opt of allOptions) {
    const arr = optionsByQId.get(opt.questionId) ?? [];
    arr.push(opt);
    optionsByQId.set(opt.questionId, arr);
  }

  // Deterministic realistic baseline aligned with the prompt's Module 2 example:
  // Strong: OOP (90%), Exception Handling (88%), Variables (85%)
  // Needs Improvement: Arrays (55% recent 50%, high response time), Collections (48%)
  // DSA: 62%, DBMS: 45%, Web: 80%
  const baselinePlan: Array<{
    topicSlug: string;
    targetAccuracy: number;
    avgResponseSec: number;
    daysAgo: number;
    attemptNumber: number;
  }> = [
    { topicSlug: 'variables', targetAccuracy: 85, avgResponseSec: 13.5, daysAgo: 18, attemptNumber: 1 },
    { topicSlug: 'oop', targetAccuracy: 90, avgResponseSec: 15.2, daysAgo: 14, attemptNumber: 1 },
    { topicSlug: 'exception-handling', targetAccuracy: 88, avgResponseSec: 14.0, daysAgo: 11, attemptNumber: 1 },
    { topicSlug: 'http-rest-apis', targetAccuracy: 80, avgResponseSec: 12.8, daysAgo: 9, attemptNumber: 1 },
    { topicSlug: 'stacks-queues', targetAccuracy: 62, avgResponseSec: 19.4, daysAgo: 7, attemptNumber: 1 },
    { topicSlug: 'sql-joins-normalization', targetAccuracy: 45, avgResponseSec: 23.1, daysAgo: 5, attemptNumber: 1 },
    { topicSlug: 'collections', targetAccuracy: 48, avgResponseSec: 24.5, daysAgo: 3, attemptNumber: 1 },
    { topicSlug: 'arrays', targetAccuracy: 60, avgResponseSec: 25.0, daysAgo: 4, attemptNumber: 1 },
    { topicSlug: 'arrays', targetAccuracy: 50, avgResponseSec: 29.8, daysAgo: 1, attemptNumber: 2 },
  ];

  for (const item of baselinePlan) {
    const topic = topicBySlug.get(item.topicSlug);
    if (!topic) continue;
    const quiz = quizByTopicId.get(topic.id);
    if (!quiz) continue;
    const topicQs = allQuestions.filter((q) => q.topicId === topic.id);
    if (topicQs.length === 0) continue;

    const totalQ = topicQs.length;
    const correctCount = Math.max(0, Math.min(totalQ, Math.round((item.targetAccuracy / 100) * totalQ)));
    const incorrectCount = totalQ - correctCount;
    const actualAccuracy = Math.round((correctCount / totalQ) * 1000) / 10;
    const totalMarks = topicQs.reduce((s, q) => s + q.marks, 0);
    const earnedMarks = topicQs
      .slice(0, correctCount)
      .reduce((s, q) => s + q.marks, 0);

    const statusLabel =
      actualAccuracy >= 75
        ? 'Strong'
        : actualAccuracy >= 55
        ? 'Average'
        : 'Needs Improvement';

    const completedAt = new Date(Date.now() - item.daysAgo * 24 * 60 * 60 * 1000);
    const startedAt = new Date(completedAt.getTime() - Math.round(item.avgResponseSec * totalQ) * 1000);

    const [attempt] = await db
      .insert(quizAttempts)
      .values({
        studentId,
        quizId: quiz.id,
        subjectId: topic.subjectId,
        topicId: topic.id,
        status: 'completed',
        totalQuestions: totalQ,
        correctCount,
        incorrectCount,
        totalMarks,
        earnedMarks,
        accuracyPercent: actualAccuracy,
        durationSeconds: Math.round(item.avgResponseSec * totalQ),
        avgResponseTimeSeconds: item.avgResponseSec,
        performanceStatus: statusLabel,
        startedAt,
        completedAt,
      })
      .returning();

    for (let i = 0; i < topicQs.length; i++) {
      const q = topicQs[i];
      const opts = optionsByQId.get(q.id) ?? [];
      const correctOpt = opts.find((o) => o.isCorrect);
      const wrongOpt = opts.find((o) => !o.isCorrect);
      const isRight = i < correctCount;
      const chosenOpt = isRight ? correctOpt : wrongOpt;

      await db.insert(studentAnswers).values({
        attemptId: attempt.id,
        questionId: q.id,
        selectedOptionId: chosenOpt?.id ?? null,
        isCorrect: isRight,
        responseTimeSeconds: item.avgResponseSec,
        answeredAt: completedAt,
      });
    }

    await db.insert(learningHistory).values({
      studentId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      activityType: 'quiz_completed',
      title: `${quiz.title} (Starter Baseline)`,
      scorePercent: actualAccuracy,
      performanceStatus: statusLabel,
      details: `Scored ${correctCount}/${totalQ} (${actualAccuracy}%) in ${Math.round(item.avgResponseSec * totalQ)}s.`,
      occurredAt: completedAt,
    });
  }

  await recomputeStudentAnalyticsAndRecommendations(studentId, userId);
}

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const existingSubjects = await db.select({ total: count() }).from(subjects);
    if ((existingSubjects[0]?.total ?? 0) > 0) {
      return;
    }

    // Create demo accounts for Student, Parent, and Teacher/Admin
    const demoPassHash = hashPassword('TutorDemo123!');

    const [teacherUser] = await db
      .insert(users)
      .values({
        uid: 'demo-teacher-001',
        email: 'dr.sharma@adaptivetutor.edu',
        passwordHash: demoPassHash,
        fullName: 'Dr. Kavita Sharma',
        role: 'teacher',
        ageGroup: '25+',
      })
      .onConflictDoNothing({ target: users.email })
      .returning();

    const [studentUser] = await db
      .insert(users)
      .values({
        uid: 'demo-student-001',
        email: 'alex.student@adaptivetutor.edu',
        passwordHash: demoPassHash,
        fullName: 'Alex Rivera',
        role: 'student',
        ageGroup: '16-18',
      })
      .onConflictDoNothing({ target: users.email })
      .returning();

    const [parentUser] = await db
      .insert(users)
      .values({
        uid: 'demo-parent-001',
        email: 'priya.parent@adaptivetutor.edu',
        passwordHash: demoPassHash,
        fullName: 'Priya Rivera',
        role: 'parent',
        ageGroup: '25+',
      })
      .onConflictDoNothing({ target: users.email })
      .returning();

    let studentRowId: number | null = null;
    if (teacherUser) {
      await db.insert(teachers).values({ userId: teacherUser.id }).onConflictDoNothing();
    }
    if (studentUser) {
      const [s] = await db
        .insert(students)
        .values({
          userId: studentUser.id,
          gradeLevel: 'B.Sc. Computer Science — Year 2',
          learningGoal: 'Strengthen Java Arrays, Collections & SQL before midterms',
          dailyTargetMinutes: 45,
          consentGiven: true,
        })
        .onConflictDoNothing()
        .returning();
      studentRowId = s?.id ?? null;
    }
    if (parentUser && studentRowId) {
      const [p] = await db
        .insert(parents)
        .values({ userId: parentUser.id, phone: '+1-555-0142' })
        .onConflictDoNothing()
        .returning();
      if (p) {
        await db
          .insert(studentParentLinks)
          .values({
            studentId: studentRowId,
            parentId: p.id,
            relationship: 'Mother',
            status: 'active',
            shareDetailedScores: true,
            consentApproved: true,
          })
          .onConflictDoNothing();
      }
    }

    // Seed Curriculum (Subjects, Topics, Questions, Options, Quizzes)
    for (let sIdx = 0; sIdx < CURRICULUM.length; sIdx++) {
      const subjInput = CURRICULUM[sIdx];
      const [subj] = await db
        .insert(subjects)
        .values({
          slug: subjInput.slug,
          name: subjInput.name,
          description: subjInput.description,
          iconName: subjInput.iconName,
          difficultyLevel: subjInput.difficultyLevel,
          accentColor: subjInput.accentColor,
          sortOrder: sIdx + 1,
        })
        .returning();

      for (let tIdx = 0; tIdx < subjInput.topics.length; tIdx++) {
        const tInput = subjInput.topics[tIdx];
        const [topic] = await db
          .insert(topics)
          .values({
            subjectId: subj.id,
            slug: tInput.slug,
            title: tInput.title,
            summary: tInput.summary,
            learningMaterial: tInput.learningMaterial,
            recommendedDifficulty: tInput.recommendedDifficulty,
            sortOrder: tIdx + 1,
          })
          .returning();

        for (const qInput of tInput.questions) {
          const [q] = await db
            .insert(questions)
            .values({
              subjectId: subj.id,
              topicId: topic.id,
              questionText: qInput.questionText,
              explanation: qInput.explanation,
              difficulty: qInput.difficulty,
              marks: qInput.marks,
              createdByUserId: teacherUser?.id ?? null,
            })
            .returning();

          const labels = ['A', 'B', 'C', 'D'];
          for (let oIdx = 0; oIdx < qInput.options.length; oIdx++) {
            await db.insert(questionOptions).values({
              questionId: q.id,
              optionLabel: labels[oIdx],
              optionText: qInput.options[oIdx],
              isCorrect: oIdx === qInput.correctIndex,
            });
          }
        }

        await db.insert(quizzes).values({
          subjectId: subj.id,
          topicId: topic.id,
          title: `${tInput.title} Adaptive Assessment`,
          description: `Diagnostic and adaptive practice quiz covering ${tInput.title} in ${subjInput.name}.`,
          difficulty: tInput.recommendedDifficulty,
          timeLimitSeconds: Math.max(180, tInput.questions.length * 60),
          questionCount: tInput.questions.length,
        });
      }
    }

    if (studentRowId && studentUser) {
      await seedSampleBaselineForStudent(studentRowId, studentUser.id);
      await db.insert(notifications).values({
        userId: studentUser.id,
        title: 'Welcome to Explainable AI Adaptive Tutor',
        message: 'Your diagnostic baseline is ready. Explore why Arrays is recommended next.',
        category: 'system',
        isRead: false,
      });
    }
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}
