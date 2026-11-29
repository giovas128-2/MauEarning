import { StyleSheet, Text, View } from 'react-native';

export default function Cesar() {
  return (
    <View>
      <Text style={styles.name}>César</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#2a07f4',
    fontSize: 50,
  },
});