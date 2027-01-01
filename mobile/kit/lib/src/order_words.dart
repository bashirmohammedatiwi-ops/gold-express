import 'contracts.g.dart';

/// السيرفر يقول «شحنة» في رسائل يقرؤها موظفونا أيضاً، والتاجر يقرأ «طلب» في كل شاشاته.
/// لنص من عندنا فقط: ملاحظة كتبها إنسان لا تمر من هنا.
String inOrderWords(String text) =>
    orderSentences[text] ??
    orderPatterns.fold(text, (said, pattern) => said.replaceAll(pattern.$1, pattern.$2));

/// جملتنا كاملة أو النص كما هو. لخانة قد يكون فيها ما كتبه إنسان
String oursInOrderWords(String text) => orderSentences[text] ?? text;
