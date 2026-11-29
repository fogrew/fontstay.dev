export type SampleLanguage = 'en' | 'ru' | 'el' | 'ar' | 'th' | 'vi';

export interface Sample {
  title: string;
  intro: string;
  heading: string;
  paragraphs: string[];
  items: string[];
  subheading: string;
  quote: string;
  buttons: string[];
}

export const samples: Record<SampleLanguage, Sample> = {
  en: {
    title: 'Fonts that stay put',
    intro:
      'A page first paints with a fallback font and then swaps to the web font. When the two fonts differ in width or height, every line below the swap moves.',
    heading: 'Why layout shifts happen',
    paragraphs: [
      'Text set in a fallback font rarely has the same width as the same text in the web font, so words wrap differently and paragraphs gain or lose lines. The content underneath is pushed down or pulled up by the difference.',
      'Adjusting the size and the vertical metrics of the fallback font makes both fonts occupy nearly the same space, which keeps the swap from moving anything on the page.',
      'Short strings such as buttons, menu items and captions mostly change in width, while long paragraphs mostly change in height because of different line breaks.',
    ],
    items: [
      'Match the width of every glyph',
      'Match ascent and descent',
      'Keep the line gap equal',
      'Measure the result',
    ],
    subheading: 'A quotation to wrap',
    quote:
      'The quick brown fox jumps over the lazy dog while the sphinx of black quartz judges my vow.',
    buttons: ['Download', 'Learn more', 'Sign in'],
  },
  ru: {
    title: 'Шрифты, которые не двигают страницу',
    intro:
      'Страница сначала рисуется запасным шрифтом, а потом меняет его на веб-шрифт. Если шрифты различаются шириной или высотой, всё ниже места замены сдвигается.',
    heading: 'Почему возникают сдвиги вёрстки',
    paragraphs: [
      'Текст запасным шрифтом редко занимает столько же места, сколько тот же текст веб-шрифтом, поэтому слова переносятся иначе, а абзацы получают или теряют строки. Содержимое ниже сдвигается на эту разницу.',
      'Подгонка размера и вертикальных метрик запасного шрифта делает так, что оба шрифта занимают почти одинаковое место, и замена ничего не двигает.',
      'Короткие строки вроде кнопок, пунктов меню и подписей в основном меняются по ширине, а длинные абзацы чаще меняются по высоте из-за других переносов строк.',
    ],
    items: [
      'Совпадение ширины каждого глифа',
      'Совпадение верхнего и нижнего выносов',
      'Одинаковый межстрочный зазор',
      'Измерение результата',
    ],
    subheading: 'Цитата для переноса',
    quote:
      'Съешь же ещё этих мягких французских булок да выпей чаю, пока шустрая лиса прыгает через ленивую собаку.',
    buttons: ['Скачать', 'Подробнее', 'Войти'],
  },
  el: {
    title: 'Γραμματοσειρές που μένουν στη θέση τους',
    intro:
      'Η σελίδα σχεδιάζεται πρώτα με μια εφεδρική γραμματοσειρά και μετά την αντικαθιστά με τη γραμματοσειρά του ιστότοπου. Όταν οι δύο διαφέρουν σε πλάτος ή ύψος, κάθε γραμμή κάτω από το σημείο της αλλαγής μετακινείται.',
    heading: 'Γιατί συμβαίνουν οι μετατοπίσεις',
    paragraphs: [
      'Το κείμενο με εφεδρική γραμματοσειρά σπάνια έχει το ίδιο πλάτος με το ίδιο κείμενο στη γραμματοσειρά του ιστότοπου, έτσι οι λέξεις αναδιπλώνονται διαφορετικά και οι παράγραφοι κερδίζουν ή χάνουν γραμμές.',
      'Η προσαρμογή του μεγέθους και των κατακόρυφων μετρήσεων της εφεδρικής γραμματοσειράς κάνει τις δύο να καταλαμβάνουν σχεδόν τον ίδιο χώρο, ώστε η αλλαγή να μη μετακινεί τίποτα στη σελίδα.',
      'Τα σύντομα κείμενα, όπως κουμπιά, στοιχεία μενού και λεζάντες, αλλάζουν κυρίως σε πλάτος, ενώ οι μεγάλες παράγραφοι αλλάζουν κυρίως σε ύψος λόγω των διαφορετικών αλλαγών γραμμής.',
    ],
    items: [
      'Ίδιο πλάτος για κάθε γλύφο',
      'Ίδια ανιούσα και κατιούσα',
      'Ίσο διάκενο γραμμών',
      'Μέτρηση του αποτελέσματος',
    ],
    subheading: 'Ένα παράθεμα για αναδίπλωση',
    quote:
      'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία, ενώ ο γρήγορος αετός πετά πάνω από τα ήσυχα βουνά της πατρίδας.',
    buttons: ['Λήψη', 'Μάθετε περισσότερα', 'Σύνδεση'],
  },
  ar: {
    title: 'خطوط تبقى في مكانها',
    intro:
      'تُرسم الصفحة أولاً بخط احتياطي ثم تستبدله بخط الويب. وعندما يختلف الخطان في العرض أو الارتفاع، يتحرك كل سطر يقع أسفل موضع الاستبدال.',
    heading: 'لماذا يحدث انزياح التخطيط',
    paragraphs: [
      'نادراً ما يشغل النص المكتوب بالخط الاحتياطي العرض نفسه الذي يشغله بخط الويب، لذلك تلتف الكلمات بطريقة مختلفة وتكسب الفقرات أسطراً أو تفقدها، فيندفع المحتوى الذي تحتها إلى الأسفل أو إلى الأعلى.',
      'ضبط حجم الخط الاحتياطي ومقاييسه الرأسية يجعل الخطين يشغلان المساحة نفسها تقريباً، فلا يتحرك أي شيء في الصفحة عند الاستبدال.',
      'تتغير النصوص القصيرة مثل الأزرار وعناصر القوائم والتعليقات في عرضها غالباً، أما الفقرات الطويلة فتتغير في ارتفاعها بسبب اختلاف مواضع نهاية الأسطر.',
    ],
    items: [
      'طابق عرض كل حرف',
      'طابق الارتفاع والانخفاض',
      'أبق المسافة بين الأسطر متساوية',
      'قس النتيجة',
    ],
    subheading: 'اقتباس لاختبار الالتفاف',
    quote:
      'العلم يرفع بيوتاً لا عماد لها، والجهل يهدم بيت العز والكرم، فاقرأ كثيراً وتعلم كل يوم شيئاً جديداً.',
    buttons: ['تنزيل', 'اعرف المزيد', 'تسجيل الدخول'],
  },
  th: {
    title: 'ฟอนต์ที่ไม่ทำให้หน้าเว็บขยับ',
    intro:
      'หน้าเว็บจะแสดงผล ด้วยฟอนต์สำรองก่อน แล้วจึงเปลี่ยน เป็นเว็บฟอนต์ เมื่อฟอนต์ทั้งสอง กว้างหรือสูงไม่เท่ากัน ทุกบรรทัด ที่อยู่ใต้จุดที่เปลี่ยน ก็จะเลื่อนตำแหน่ง',
    heading: 'ทำไมเค้าโครงจึงเลื่อน',
    paragraphs: [
      'ข้อความในฟอนต์สำรอง มักกว้างไม่เท่ากับ ข้อความเดียวกัน ในเว็บฟอนต์ คำจึงตัดบรรทัด ต่างกัน และย่อหน้า มีบรรทัดเพิ่มขึ้นหรือลดลง เนื้อหาด้านล่าง จึงถูกดันลง หรือดึงขึ้นตามส่วนต่าง',
      'การปรับขนาด และค่าแนวตั้ง ของฟอนต์สำรอง ทำให้ฟอนต์ทั้งสอง ใช้พื้นที่เกือบเท่ากัน การเปลี่ยนฟอนต์ จึงไม่ทำให้ สิ่งใดบนหน้าเว็บขยับ',
      'ข้อความสั้น เช่น ปุ่ม รายการเมนู และคำบรรยายภาพ มักเปลี่ยนที่ความกว้าง ส่วนย่อหน้ายาว มักเปลี่ยนที่ความสูง เพราะตัดบรรทัด ไม่เหมือนกัน',
    ],
    items: ['ความกว้างของทุกอักขระตรงกัน', 'ส่วนบนและส่วนล่างตรงกัน', 'ระยะห่างบรรทัดเท่ากัน', 'วัดผลลัพธ์'],
    subheading: 'คำคมสำหรับทดสอบการตัดบรรทัด',
    quote: 'เป็นมนุษย์สุดประเสริฐเลิศคุณค่า กว่าบรรดาฝูงสัตว์เดรัจฉาน จงฝ่าฟันพัฒนาวิชาการ อย่าล้างผลาญฤๅเข่นฆ่าบีฑาใคร',
    buttons: ['ดาวน์โหลด', 'ดูเพิ่มเติม', 'เข้าสู่ระบบ'],
  },
  vi: {
    title: 'Phông chữ không làm trang bị xê dịch',
    intro:
      'Trang được vẽ trước bằng phông chữ dự phòng rồi mới đổi sang phông chữ web. Khi hai phông khác nhau về chiều rộng hoặc chiều cao, mọi dòng nằm dưới chỗ thay đổi đều bị dịch chuyển.',
    heading: 'Vì sao bố cục bị xê dịch',
    paragraphs: [
      'Văn bản viết bằng phông dự phòng hiếm khi rộng bằng chính văn bản đó viết bằng phông web, nên các từ xuống dòng khác đi và đoạn văn có thêm hoặc mất bớt dòng. Nội dung bên dưới bị đẩy xuống hoặc kéo lên theo phần chênh lệch.',
      'Điều chỉnh kích thước và các số đo theo chiều dọc của phông dự phòng giúp hai phông chiếm gần như cùng một khoảng không gian, nhờ đó việc đổi phông không làm gì trên trang di chuyển.',
      'Những chuỗi ngắn như nút bấm, mục trong trình đơn và chú thích chủ yếu thay đổi về chiều rộng, còn đoạn văn dài phần lớn thay đổi về chiều cao vì ngắt dòng khác nhau.',
    ],
    items: [
      'Khớp chiều rộng của mọi ký tự',
      'Khớp phần trên và phần dưới',
      'Giữ nguyên khoảng cách dòng',
      'Đo lại kết quả',
    ],
    subheading: 'Một câu trích để xuống dòng',
    quote:
      'Dưới bầu trời xanh thẳm, những cánh đồng lúa chín vàng trải dài đến tận chân núi phía xa.',
    buttons: ['Tải xuống', 'Tìm hiểu thêm', 'Đăng nhập'],
  },
};
